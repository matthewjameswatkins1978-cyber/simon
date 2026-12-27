using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Text.Json;
using System.Diagnostics;

static class Program {
    const string Origin="https://post.localhost";
    const string Entry=Origin+"/post/runtime.html";
    static readonly string Files=Path.Combine(AppContext.BaseDirectory,"assets");
    static readonly string Profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"POST","FirstJam");
    static Form main, audience;
    static WebView2 player;
    static CoreWebView2Environment env;
    static bool probe;
    static int result=1;
    [STAThread] static int Main(string[] args){
        probe=args.Length==1 && args[0]=="--probe";
        ApplicationConfiguration.Initialize();
        main=new Form{Text="POST  /  First Jam   ·   Windows beta",ClientSize=new Size(1280,720),BackColor=Color.Black,StartPosition=FormStartPosition.CenterScreen};
        if(probe){main.Opacity=0;main.ShowInTaskbar=false;}
        main.Shown+=async (_,_)=>{
            try{
                var options=new CoreWebView2EnvironmentOptions{AreBrowserExtensionsEnabled=false};
                if(probe)Console.WriteLine(Path.GetTempPath());env=await CoreWebView2Environment.CreateAsync(null,probe?Path.Combine(Path.GetTempPath(),"POST-beta-check"):Profile,options);
                if(probe)Console.WriteLine("environment");player=await Attach(main,false);
                if(probe)Console.WriteLine("attached");player.CoreWebView2.Navigate(Entry);
                if(probe){await Task.Delay(1000);await Probe();}
                else result=0;
            }catch(Exception ex){Fail(ex.ToString());}
        };
        main.FormClosed+=(_,_)=>audience?.Close();
        Application.Run(main);
        return result;
    }
    static void Fail(string message){
        result=1;
        if(probe)Console.Error.WriteLine(message);
        else MessageBox.Show("POST stopped. Reopen the application to begin stopped.\n"+message,"POST");
        main.Close();
    }
    static async Task<WebView2> Attach(Form surface,bool output){
        var view=new WebView2{Dock=DockStyle.Fill,DefaultBackgroundColor=Color.Black,AllowExternalDrop=false};
        surface.Controls.Add(view);
        await view.EnsureCoreWebView2Async(env).WaitAsync(TimeSpan.FromSeconds(20));
        var w=view.CoreWebView2;
        var s=w.Settings;
        s.AreDefaultContextMenusEnabled=false;s.AreDevToolsEnabled=false;s.AreBrowserAcceleratorKeysEnabled=false;
        s.IsStatusBarEnabled=false;s.AreHostObjectsAllowed=false;s.IsWebMessageEnabled=false;
        s.IsPasswordAutosaveEnabled=false;s.IsGeneralAutofillEnabled=false;s.IsZoomControlEnabled=false;
        w.PermissionRequested+=(_,e)=>e.State=CoreWebView2PermissionState.Deny;
        w.DownloadStarting+=(_,e)=>e.Cancel=true;
        w.NavigationStarting+=(_,e)=>e.Cancel=output?e.Uri!="about:blank":e.Uri!=Entry;
        w.FrameNavigationStarting+=(_,e)=>e.Cancel=output||!(e.Uri==Origin+"/post/jam.html"||e.Uri==Origin+"/post/index.html"||e.Uri=="about:blank");
        w.SetVirtualHostNameToFolderMapping("post.localhost",Files,CoreWebView2HostResourceAccessKind.DenyCors); w.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
        w.WebResourceRequested+=(_,e)=>{
            var u=new Uri(e.Request.Uri);
            if(u.Scheme=="blob"||u.Scheme=="about")return;
            if(e.Request.Method!="GET"||u.GetLeftPart(UriPartial.Authority)!=Origin){
                e.Response=env.CreateWebResourceResponse(null,403,"Denied","");return;
            }
        };
        w.ProcessFailed+=(_,e)=>{
            if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited||e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited){
                if(output)surface.Close();else Fail($"Rendering process exited {e.ProcessFailedKind} {e.Reason} {e.ExitCode} {e.ProcessDescription}");
            }
        };
        w.NewWindowRequested+=async (_,e)=>{
            e.Handled=true;
            if(output||!e.IsUserInitiated||e.Uri!="about:blank"||audience!=null)return;
            using var hold=e.GetDeferral();
            try{
                var screen=Screen.AllScreens.FirstOrDefault(x=>x.DeviceName!=Screen.FromControl(main).DeviceName);
                audience=new Form{Text="POST / Program",BackColor=Color.Black,ClientSize=new Size(960,540)};
                if(screen!=null){
                    audience.FormBorderStyle=FormBorderStyle.None;audience.StartPosition=FormStartPosition.Manual;
                    audience.Bounds=screen.Bounds;
                }
                audience.FormClosed+=(_,_)=>audience=null;
                audience.Show();
                var display=await Attach(audience,true);
                e.NewWindow=display.CoreWebView2;
            }catch{audience?.Close();}
        };
        return view;
    }
    static async Task Probe(){
        var timer=Stopwatch.StartNew();
        while(timer.ElapsedMilliseconds<20000){
            await Task.Delay(250);
            string raw=await player.ExecuteScriptAsync("(()=>{let d=document.querySelector('#desk')?.contentDocument;if(!d)return null;let t=d.querySelector('iframe')?.contentDocument;return {ready:d.querySelector('#start')?.disabled===false,session:t?.querySelector('#run')?.disabled===false,status:d.querySelector('#status')?.textContent,health:d.querySelector('#health')?.textContent,worker:typeof Worker,webgl2:!!document.createElement('canvas').getContext('webgl2'),gpu:!!navigator.gpu}})()");
            if(raw=="null")continue;
            using var doc=JsonDocument.Parse(raw);
            var info=doc.RootElement;
            if(info.GetProperty("ready").GetBoolean()&&info.GetProperty("session").GetBoolean()){
                Console.WriteLine(env.BrowserVersionString+" "+raw);result=0;main.Close();return;
            }
            if(timer.ElapsedMilliseconds>18000)Console.WriteLine(raw);
        }
        throw new Exception("Preparation or worker failed");
    }
}



