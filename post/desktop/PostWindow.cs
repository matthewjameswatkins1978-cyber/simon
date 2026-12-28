using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class PostWindow : Form {
    readonly WebView2 view=new(){Dock=DockStyle.Fill,DefaultBackgroundColor=Color.FromArgb(11,16,22),AllowExternalDrop=false};
    readonly string url;
    readonly Uri home;
    readonly bool verify;
    readonly bool projector;
    Exception failure;
    bool expanded,saveRequested;
    FormWindowState savedState;
    Rectangle savedBounds;
    string fullDisplay;
    bool recovering;
    static Rectangle Recover(Rectangle bounds,Rectangle[] available,Rectangle home){
        var header=new Rectangle(bounds.X,bounds.Y,bounds.Width,32);
        if(available.Any(area=>{
            var r=Rectangle.Intersect(area,header);
            return r.Width>=120&&r.Height>=16;
        }))return bounds;
        int w=Math.Min(bounds.Width,home.Width),h=Math.Min(bounds.Height,home.Height);
        return new Rectangle(home.X+(home.Width-w)/2,home.Y+(home.Height-h)/2,w,h);
    }
    protected override void WndProc(ref Message message){
        base.WndProc(ref message);
        if(message.Msg!=0x007e||!IsHandleCreated||recovering)return; // WM_DISPLAYCHANGE
        recovering=true;
        BeginInvoke(new Action(async ()=>{
            try{
                await Task.Delay(400);
                if(IsDisposed||Disposing||Screen.PrimaryScreen==null)return;
                var all=Screen.AllScreens;
                if(expanded){
                    var same=all.FirstOrDefault(s=>s.DeviceName==fullDisplay);
                    if(projector&&(same==null||Owner!=null&&Screen.FromControl(Owner).DeviceName==same.DeviceName)){
                        if(view.CoreWebView2?.ContainsFullScreenElement==true)
                            await view.CoreWebView2.ExecuteScriptAsync("document.exitFullscreen().catch(()=>{})");
                        if(IsDisposed)return;
                        Fullscreen(false);
                    }else{
                        var current=same??Screen.PrimaryScreen;
                        fullDisplay=current.DeviceName;Bounds=current.Bounds;
                    }
                }
                if(!expanded&&WindowState==FormWindowState.Normal)
                    Bounds=Recover(Bounds,all.Select(s=>s.WorkingArea).ToArray(),Screen.PrimaryScreen.WorkingArea);
            }catch(Exception e){if(verify)failure=e;}
            finally{recovering=false;}
        }));
    }
    void NextOutput(){
        var output=projector?this:OwnedForms.OfType<PostWindow>().FirstOrDefault(p=>p.projector);
        var all=Screen.AllScreens;
        if(output==null||all.Length<2)return;
        var current=Screen.FromControl(output);
        var index=Array.FindIndex(all,s=>s.DeviceName==current.DeviceName);
        var next=all[(index+1)%all.Length];
        if(!output.expanded)output.Fullscreen(true);
        output.fullDisplay=next.DeviceName;
        output.Bounds=next.Bounds;
    }
    PostWindow(string address,bool check,bool output=false) {
        url=address;home=new Uri(address);verify=check;projector=output;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Text=output?"POST / Program":"POST";
        BackColor=Color.FromArgb(11,16,22);
        ClientSize=output?new Size(960,540):new Size(1366,800);
        StartPosition=FormStartPosition.CenterScreen;
        if(verify){Opacity=0;ShowInTaskbar=false;}
        else if(!output){
            StartPosition=FormStartPosition.Manual;
            var area=Screen.PrimaryScreen.WorkingArea;
            Bounds=new Rectangle(area.X+area.Width/12,area.Y+area.Height/12,area.Width*5/6,area.Height*5/6);
        }
        if(!output)Fullscreen(true);
        Controls.Add(view);
    }
    public static Task RunStudio(string address,bool verify){
        var done=new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread=new Thread(()=>{
            try{
                Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
                Application.EnableVisualStyles();
                using var form=new PostWindow(address,verify);
                form.Shown+=async (_,_)=>{
                    try{
                        var path=verify?Path.Combine(Path.GetTempPath(),"POST-verify-"+Guid.NewGuid().ToString("N")):
                            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"POST","Runtime");
                        var env=await CoreWebView2Environment.CreateAsync(null,path);
                        if(form.IsDisposed)return;
                        await form.Configure(env);
                        form.view.CoreWebView2.Navigate(address);
                        if(verify){await form.Check();form.Close();}
                    }catch(Exception ex){form.failure=ex;form.Close();}
                };
                Application.Run(form);
                if(form.failure!=null)throw form.failure;
                done.SetResult();
            }catch(Exception ex){done.SetException(ex);}
        });
        thread.SetApartmentState(ApartmentState.STA);thread.Start();
        return done.Task;
    }
    bool Local(string raw,out Uri u)=>Uri.TryCreate(raw,UriKind.Absolute,out u)&&u.Scheme==home.Scheme&&u.Host==home.Host&&u.Port==home.Port;
    bool Page(string raw)=>projector?raw=="about:blank":Local(raw,out var u)&&u.AbsolutePath==home.AbsolutePath;
    void Fullscreen(bool enabled){
        if(expanded==enabled)return;
        expanded=enabled;
        if(enabled){
            var screen=projector?Screen.FromControl(this):Screen.PrimaryScreen;
            fullDisplay=screen.DeviceName;
            savedState=WindowState;savedBounds=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
            WindowState=FormWindowState.Normal;FormBorderStyle=FormBorderStyle.None;Bounds=screen.Bounds;
        }else{
            FormBorderStyle=FormBorderStyle.Sizable;
            Bounds=Recover(savedBounds,Screen.AllScreens.Select(s=>s.WorkingArea).ToArray(),Screen.PrimaryScreen.WorkingArea);
            WindowState=savedState;
        }
    }
    async Task Configure(CoreWebView2Environment env){
        await view.EnsureCoreWebView2Async(env);
        var core=view.CoreWebView2;
        view.KeyDown+=(_,e)=>{
            if(e.KeyCode==Keys.F11&&!e.Control&&!e.Alt&&!e.Shift)Fullscreen(!expanded);
            if(e.Control&&e.Shift&&e.KeyCode==Keys.P){NextOutput();e.Handled=true;}
            if(projector&&e.KeyCode==Keys.Escape&&expanded&&!core.ContainsFullScreenElement)Fullscreen(false);
        };
        var settings=core.Settings;
        settings.AreDevToolsEnabled=false;
        settings.AreDefaultContextMenusEnabled=false;
        settings.AreBrowserAcceleratorKeysEnabled=false;
        settings.IsStatusBarEnabled=false;
        settings.IsZoomControlEnabled=false;
        settings.IsPinchZoomEnabled=false;
        settings.IsSwipeNavigationEnabled=false;
        settings.IsPasswordAutosaveEnabled=false;
        settings.IsGeneralAutofillEnabled=false;
        settings.AreHostObjectsAllowed=false;
        settings.IsWebMessageEnabled=!projector;
        if(!projector){
            var midi=new MidiInput(this,core);
            FormClosing+=(_,_)=>midi.Dispose();
            core.WebMessageReceived+=(_,e)=>{
                if(!Page(e.Source))return;
                try{
                    var command=e.TryGetWebMessageAsString();
                    if(command=="post-window-restore"){if(expanded&&!core.ContainsFullScreenElement)Fullscreen(false);}
                    else midi.Request(command);
                }
                catch(ArgumentException){}
            };
        }
        if(verify){
            core.ProcessFailed+=(_,e)=>Console.WriteLine("Renderer failed "+e.ProcessFailedKind+" "+e.Reason+" "+e.ExitCode);
            core.NavigationCompleted+=(_,e)=>Console.WriteLine("Loaded "+e.IsSuccess+" "+e.WebErrorStatus);
            core.NavigationStarting+=(_,e)=>Console.WriteLine("Navigation "+e.Uri);
            core.FrameNavigationStarting+=(_,e)=>Console.WriteLine("Frame "+e.Uri);
        }
        core.NavigationStarting+=(_,e)=>e.Cancel=!Page(e.Uri);
        core.FrameNavigationStarting+=(_,e)=>e.Cancel=projector||!(e.Uri=="about:blank"||
            Local(e.Uri,out var u)&&(u.AbsolutePath=="/post/jam.html"||u.AbsolutePath=="/post/index.html"));
        core.LaunchingExternalUriScheme+=(_,e)=>e.Cancel=true;
        core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
        core.WebResourceRequested+=(_,e)=>{
            var raw=e.Request.Uri;
            if(!Local(raw,out var requestUri)&&!raw.StartsWith("blob:"+home.GetLeftPart(UriPartial.Authority)+"/",StringComparison.Ordinal)&&raw!="about:blank")
                e.Response=env.CreateWebResourceResponse(Stream.Null,403,"POST only","Content-Type: text/plain");
        };
        core.PermissionRequested+=(_,e)=>{
            if(projector||!Local(e.Uri,out var requestingOrigin)||!(e.PermissionKind==CoreWebView2PermissionKind.Microphone||
                e.PermissionKind==CoreWebView2PermissionKind.ClipboardRead||e.PermissionKind.ToString()=="Midi"))
                e.State=CoreWebView2PermissionState.Deny;
        };
        core.DownloadStarting+=(_,e)=>{
            e.Handled=true;
            if(projector||!e.DownloadOperation.Uri.StartsWith("blob:"+home.GetLeftPart(UriPartial.Authority)+"/",StringComparison.Ordinal)){e.Cancel=true;return;}
            if(verify){saveRequested=true;e.Cancel=true;return;}
            var def=e.GetDeferral();
            BeginInvoke(new Action(()=>{
                try{
                    using var save=new SaveFileDialog{FileName=Path.GetFileName(e.ResultFilePath),Title="Save from POST",OverwritePrompt=true};
                    if(save.ShowDialog(this)==DialogResult.OK)e.ResultFilePath=save.FileName;
                    else e.Cancel=true;
                }finally{def.Complete();}
            }));
        };
        core.ContainsFullScreenElementChanged+=(_,_)=>Fullscreen(core.ContainsFullScreenElement);
        core.WindowCloseRequested+=(_,_)=>Close();
        core.NewWindowRequested+=async (_,e)=>{
            e.Handled=true;
            if(projector||e.Uri!="about:blank"||e.Name!="POST-Program")return;
            using var def=e.GetDeferral();
            var child=new PostWindow(url,verify,true);
            try{
                child.Show(this);
                await child.Configure(env);
                e.NewWindow=child.view.CoreWebView2;
            }catch(Exception ex){child.Dispose();if(verify)failure=ex;}
        };
    }

    async Task Check(){
        var core=view.CoreWebView2;
        var homeArea=new Rectangle(0,0,1366,728);
        var left=new Rectangle(-1920,0,1920,1080);
        var floating=new Rectangle(-1700,80,1600,900);
        if(Recover(floating,new[]{homeArea,left},homeArea)!=floating||
           !homeArea.Contains(Recover(floating,new[]{homeArea},homeArea)))
            throw new Exception("Display recovery geometry");
        if(FormBorderStyle!=FormBorderStyle.None||Bounds!=Screen.PrimaryScreen.Bounds)
            throw new Exception("Expected full screen on launch: "+Bounds+" / "+Screen.PrimaryScreen.Bounds);
        Fullscreen(false);
        if(FormBorderStyle!=FormBorderStyle.Sizable)throw new Exception("Window mode failed");
        Fullscreen(true);
        for(int i=0;i<100;i++){
            await Task.Delay(300);
            if(i%12==4)Console.WriteLine(await core.ExecuteScriptAsync("document.getElementById('desk')?.contentDocument?.getElementById('health')?.textContent"));
            if(i%12==4&&await core.ExecuteScriptAsync("document.getElementById('desk')?.contentDocument?.getElementById('health')?.textContent.startsWith('Startup failed')")=="true")
                throw new Exception("POST startup failed. See health log.");
            if(await core.ExecuteScriptAsync("!!document.getElementById('desk')?.contentDocument?.querySelector('#start:enabled')")!="true")continue;
            if(Page("https://example.invalid/")||Page("file:///")||Page("http://127.0.0.1:1/post/runtime.html"))throw new Exception("Navigation boundary");
            await core.ExecuteScriptAsync("window.d=document.getElementById('desk').contentDocument;if(!d.getElementById('gbInputs').options.length)d.getElementById('gbMidi').click()");
            await Task.Delay(1800);
            Console.WriteLine(await core.ExecuteScriptAsync("[d.getElementById('gbMidiState').textContent,d.getElementById('gbInputs').textContent]"));
            Console.WriteLine(await core.ExecuteScriptAsync("[d.getElementById('smPort').value,d.getElementById('smNote').textContent]"));
            await core.ExecuteScriptAsync("d.getElementById('smRackView').click();d.getElementById('smTestNote').click()");
            await Task.Delay(300);
            Console.WriteLine(await core.ExecuteScriptAsync("[d.getElementById('smNote').textContent,d.querySelector('.masterLine .mixBar i').style.transform]"));
            await core.ExecuteScriptAsync("d.getElementById('smRackView').click()");
            Console.WriteLine("Starting");await core.ExecuteScriptAsync("window.d=document.getElementById('desk').contentDocument;d.getElementById('start').click()");
            await Task.Delay(2100);
            Console.WriteLine(await core.ExecuteScriptAsync("[d.getElementById('smStatus').textContent,d.getElementById('health').textContent,typeof navigator.requestMIDIAccess]"));
            if(await core.ExecuteScriptAsync("!d.getElementById('smRoot').hidden&&d.getElementById('smStatus').textContent.includes('STEP')")!="true")throw new Exception("Studio clock unavailable");
            await core.ExecuteScriptAsync("d.getElementById('save').click()");
            for(int iSave=0;iSave<20&&!saveRequested;iSave++)await Task.Delay(100);
            if(!saveRequested)throw new Exception("Native save unavailable");
            await core.ExecuteScriptAsync("d.getElementById('out').click()");
            await Task.Delay(1400);
            if(OwnedForms.Length!=1||OwnedForms[0] is not PostWindow output)throw new Exception("Projector window unavailable");
            if(await output.view.CoreWebView2.ExecuteScriptAsync("document.querySelector('canvas')?.width")!="1920")
                throw new Exception("Program canvas missing");
            await core.ExecuteScriptAsync("window.open('about:blank','unrelated')");
            await Task.Delay(350);
            if(OwnedForms.Length!=1)throw new Exception("Unexpected popup");
            await core.ExecuteScriptAsync("d.getElementById('smPictures').click()");
            await Task.Delay(900);
            if(await core.ExecuteScriptAsync("!!d.querySelector('#smTiles [data-ready]')")!="true")throw new Exception("No pictures");
            core.Navigate(home.GetLeftPart(UriPartial.Authority)+"/post/jam.html");
            await Task.Delay(300);
            if(!Page(core.Source))throw new Exception("Unexpected navigation");
            await core.ExecuteScriptAsync("d.getElementById('stop').click()");
            Console.WriteLine("PASS POST fullscreen, window restore, save request, pictures, transport, navigation limits, popup limit and 1920-wide projector");
            return;
        }
        throw new Exception("Window timed out: "+await core.ExecuteScriptAsync("document.getElementById('desk')?.contentDocument?.body.innerText.slice(0,300)"));
    }
}
