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
    static async Task<int> Main(string[] args){
        bool simulate=args.SequenceEqual(new[]{"--test-host","--simulate"});
        bool test=simulate||args.SequenceEqual(new[]{"--test-host"});
#if LUNA_REHEARSAL
        // Explicit opt-in test build only. Never opens a performance window.
        if(!test||simulate||Environment.GetEnvironmentVariable("POST_LUNA_REHEARSAL")!="1")return 2;
        using var planner=new Planner(false,false);
#else
        using var planner=new Planner(test,simulate);
#endif
        Environment.SetEnvironmentVariable("OPENAI_API_KEY",null);
        bool verify=args.SequenceEqual(new[]{"--verify-window"});
        try{

            var assembly=Assembly.GetExecutingAssembly();
            var assets=assembly.GetManifestResourceNames().Where(n=>n!="AGENT.md").ToDictionary(n=>n=="worker.js"?"/exhibit/repl-worker.bundle.js":"/post/"+n);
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
            var testViews=new System.Collections.Generic.Dictionary<string,string>();
            using var viewGate=new SemaphoreSlim(1);
            app.Run(async context=>{
                var req=context.Request;var res=context.Response;
                var key=req.Path.Value;
                if(req.Host.Value!="127.0.0.1:"+context.Connection.LocalPort){
                    res.StatusCode=403;return;
                }
                if(key=="/host/view"||key=="/host/startup"){
                    var file=key=="/host/view"?layoutFile:Path.Combine(Path.GetDirectoryName(layoutFile)!,"startup.json");
                    res.Headers.CacheControl="no-store";
                    res.ContentType="application/json";
                    if(req.Headers["X-POST-Operator"].ToString()!="1" ||
                       (req.Method!="GET" && (req.Method!="PUT" || req.Headers.Origin.ToString()!="http://"+req.Host.Value ||
                       req.ContentType!="application/json"))){res.StatusCode=403;return;}
                    await viewGate.WaitAsync(context.RequestAborted);
                    try{
                        if(req.Method=="GET"){
                            await res.WriteAsync(test||verify?(testViews.TryGetValue(key,out var saved)?saved:"{}"):File.Exists(file)?await File.ReadAllTextAsync(file):"{}");
                            return;
                        }
                        using var view=await System.Text.Json.JsonDocument.ParseAsync(req.Body,cancellationToken:context.RequestAborted);
                        if(view.RootElement.ValueKind!=System.Text.Json.JsonValueKind.Object){res.StatusCode=400;return;}
                        var json=view.RootElement.GetRawText();
                        if(test||verify)testViews[key]=json;
                        else{
                            Directory.CreateDirectory(Path.GetDirectoryName(layoutFile)!);
                            await File.WriteAllTextAsync(file+".tmp",json);
                            File.Move(file+".tmp",file,true);
                        }
                        res.StatusCode=204;
                    }catch(System.Text.Json.JsonException){res.StatusCode=400;}
                    finally{viewGate.Release();}
                    return;
                }
                if(key=="/agent/status"){
                    res.Headers.CacheControl="no-store";
                    if(req.Method!="GET"||req.Headers["X-POST-Operator"].ToString()!="1"){res.StatusCode=403;return;}
                    await res.WriteAsJsonAsync(planner.Status(),context.RequestAborted);return;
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
            string url=app.Urls.Single()+"/post/runtime.html?host=windows"+(args.Contains("--factory")?"&factory=1":"")+(args.Contains("--visualiser")?"#visualiser":test||args.Contains("--desk")?"":"#studio");
            if(test){
                Console.WriteLine(url);
                await Task.WhenAny(Console.In.ReadLineAsync(),Task.Delay(180000));
            }else{
                using var gate=new Mutex(false,verify?null:@"Local\POST-FirstJam-Windows",out bool first);
                if(!first){MessageBox.Show("POST is already open.","POST");return 0;}
                await PostWindow.RunStudio(url,verify);
                GC.KeepAlive(gate);
            }
            await app.StopAsync();
            return 0;
        }catch(Exception ex){
            if(test||verify)Console.Error.WriteLine(ex);
            else MessageBox.Show(ex.Message,"POST · startup");
            return 1;
        }
    }
}
