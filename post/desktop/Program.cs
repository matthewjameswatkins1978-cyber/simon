using System;
using System.IO;
using System.Diagnostics;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

static class Program {
    static readonly string[] browsers={
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"Google","Chrome","Application","chrome.exe"),
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Microsoft","Edge","Application","msedge.exe")
    };
    static async Task<int> Main(string[] args){
        bool simulate=args.SequenceEqual(new[]{"--test-host","--simulate"});
        bool test=simulate||args.SequenceEqual(new[]{"--test-host"});
        using var planner=new Planner(test,simulate);
        Environment.SetEnvironmentVariable("OPENAI_API_KEY",null);
        bool fallback=args.SequenceEqual(new[]{"--browser"});
        try{
            var path=browsers.FirstOrDefault(File.Exists);
            var assembly=Assembly.GetExecutingAssembly();
            var assets=assembly.GetManifestResourceNames().ToDictionary(n=>n=="worker.js"?"/exhibit/repl-worker.bundle.js":"/post/"+n);
            if(!assets.ContainsKey("/post/runtime.html"))throw new Exception("The embedded show is missing.");
            var health=new HostHealth();
            var builder=WebApplication.CreateSlimBuilder(new WebApplicationOptions{ContentRootPath=AppContext.BaseDirectory});
            builder.Logging.ClearProviders();
            builder.WebHost.ConfigureKestrel(k=>{
                k.AddServerHeader=false;k.Listen(System.Net.IPAddress.Loopback,0);
                k.Limits.MaxRequestBodySize=49152;k.Limits.MaxConcurrentConnections=32;
                k.Limits.RequestHeadersTimeout=TimeSpan.FromSeconds(5);
            });
            await using var app=builder.Build();
            var layoutFile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"POST","studio-view.json");
            string testView="{}";
            using var viewGate=new SemaphoreSlim(1);
            app.Run(async context=>{
                var req=context.Request;var res=context.Response;
                var key=req.Path.Value;
                if(req.Host.Value!="127.0.0.1:"+context.Connection.LocalPort){
                    res.StatusCode=403;return;
                }
                if(key=="/host/view"){
                    res.Headers.CacheControl="no-store";
                    res.ContentType="application/json";
                    if(req.Headers["X-POST-Operator"].ToString()!="1" ||
                       (req.Method!="GET" && (req.Method!="PUT" || req.Headers.Origin.ToString()!="http://"+req.Host.Value ||
                       req.ContentType!="application/json"))){res.StatusCode=403;return;}
                    await viewGate.WaitAsync(context.RequestAborted);
                    try{
                        if(req.Method=="GET"){
                            await res.WriteAsync(test?testView:File.Exists(layoutFile)?await File.ReadAllTextAsync(layoutFile):"{}");
                            return;
                        }
                        using var view=await System.Text.Json.JsonDocument.ParseAsync(req.Body,cancellationToken:context.RequestAborted);
                        if(view.RootElement.ValueKind!=System.Text.Json.JsonValueKind.Object){res.StatusCode=400;return;}
                        var json=view.RootElement.GetRawText();
                        if(test)testView=json;
                        else{
                            Directory.CreateDirectory(Path.GetDirectoryName(layoutFile)!);
                            await File.WriteAllTextAsync(layoutFile+".tmp",json);
                            File.Move(layoutFile+".tmp",layoutFile,true);
                        }
                        res.StatusCode=204;
                    }catch(System.Text.Json.JsonException){res.StatusCode=400;}
                    finally{viewGate.Release();}
                    return;
                }
                if(key=="/agent/plan"){await planner.Handle(context);return;}
                if(req.Method!="GET"){res.StatusCode=403;return;}
                if(key=="/host/health"){
                    res.Headers.CacheControl="no-store";
                    if(req.Headers["X-POST-Operator"].ToString()!="1"){res.StatusCode=403;return;}
                    await res.WriteAsJsonAsync(health.Read(),context.RequestAborted);
                    return;
                }
                if(key=="/favicon.ico"){res.StatusCode=204;return;}
                if(!assets.TryGetValue(key,out var filename)){res.StatusCode=404;return;}
                res.ContentType=Path.GetExtension(filename) switch{
                    ".html"=>"text/html; charset=utf-8",".css"=>"text/css",".wav"=>"audio/wav",".mp4"=>"video/mp4",_=>"text/javascript"
                };
                res.Headers["Content-Security-Policy"]="default-src 'self'; media-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
                res.Headers["Permissions-Policy"]="camera=(), microphone=(self), geolocation=(), midi=(self), usb=(), serial=(), payment=()";
                res.Headers["Cache-Control"]="no-store";
                res.Headers["X-Content-Type-Options"]="nosniff";
                using var bytes=assembly.GetManifestResourceStream(filename);
                res.ContentLength=bytes.Length;
                await bytes.CopyToAsync(res.Body,context.RequestAborted);
            });
            await app.StartAsync();
            string url=app.Urls.Single()+"/post/runtime.html?host=windows"+(args.Contains("--visualiser")?"#visualiser":test||args.Contains("--desk")?"":"#studio");
            if(test){
                Console.WriteLine(url);
                await Task.WhenAny(Console.In.ReadLineAsync(),Task.Delay(180000));
            }else{
                using var gate=new Mutex(false,@"Local\POST-FirstJam-Windows",out bool first);
                if(!first){MessageBox.Show("POST is already open.","POST");return 0;}
                var profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"POST","Beta");
                if(!fallback&&path!=null){
                try{
                Directory.CreateDirectory(profile);
                var start=new ProcessStartInfo(path){UseShellExecute=false};
                foreach(string option in new[]{"--user-data-dir="+profile,"--app="+url,"--disable-extensions","--no-first-run","--no-default-browser-check","--disable-background-mode","--disable-background-networking","--window-size=1320,840"})start.ArgumentList.Add(option);
                using var browser=Process.Start(start);
                var elapsed=Stopwatch.StartNew();
                await browser.WaitForExitAsync();
                fallback=browser.ExitCode!=0||elapsed.ElapsedMilliseconds<1500;
                }catch{fallback=true;}
                }else fallback=true;
                if(fallback){
                    Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
                    MessageBox.Show("POST is running locally in your browser.\n\nKeep this window open while you play. Choose OK to stop the local server.\n\n"+url,"POST · Browser fallback");
                }
                GC.KeepAlive(gate);
            }
            await app.StopAsync();
            return 0;
        }catch(Exception ex){
            if(test)Console.Error.WriteLine(ex);
            else MessageBox.Show(ex.Message,"POST · startup");
            return 1;
        }
    }
}
