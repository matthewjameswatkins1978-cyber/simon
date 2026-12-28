using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

// Input only. A driver callback never calls the driver, the web view or the UI.
sealed class MidiInput : IDisposable {
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Caps {
        public ushort manufacturer, product;
        public uint version;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string name;
        public uint support;
    }
    delegate void Callback(IntPtr handle,uint msg,UIntPtr generation,UIntPtr data,UIntPtr time);
    [DllImport("winmm.dll")] static extern uint midiInGetNumDevs();
    [DllImport("winmm.dll")] static extern uint midiInGetDevCapsW(UIntPtr index,out Caps caps,uint size);
    [DllImport("winmm.dll")] static extern uint midiInOpen(out IntPtr handle,uint id,Callback cb,UIntPtr generation,uint flags);
    [DllImport("winmm.dll")] static extern uint midiInStart(IntPtr handle);
    [DllImport("winmm.dll")] static extern uint midiInStop(IntPtr handle);
    [DllImport("winmm.dll")] static extern uint midiInReset(IntPtr handle);
    [DllImport("winmm.dll")] static extern uint midiInClose(IntPtr handle);
    readonly Callback receive;
    readonly Timer timer=new(){Interval=1200};
    readonly Control owner;
    readonly CoreWebView2 core;
    readonly Dictionary<string,uint> inputs=new();
    string selected="",signature="";
    IntPtr device;
    volatile uint epoch;
    bool disposed;
    public MidiInput(Control owner,CoreWebView2 core){
        this.owner=owner;this.core=core;receive=Receive;
        timer.Tick+=(_,_)=>Scan(false);
    }
    void Post(object payload){
        if(!disposed&&!owner.IsDisposed)core.PostWebMessageAsJson(JsonSerializer.Serialize(payload));
    }
    void Receive(IntPtr handle,uint msg,UIntPtr generation,UIntPtr data,UIntPtr time){
        if(msg!=0x3c3||generation.ToUInt64()!=epoch)return;
        var bytes=(uint)data.ToUInt64();
        var kind=bytes&240;
        if(kind!=128&&kind!=144&&kind!=176)return;
        try{
            owner.BeginInvoke((Action)(()=>{
                if(!disposed&&generation.ToUInt64()==epoch&&device==handle)
                    Post(new{midi="data",id=selected,bytes});
            }));
        }catch(InvalidOperationException){}
    }
    void Close(){
        epoch++;
        selected="";
        if(device==IntPtr.Zero)return;
        midiInStop(device);midiInReset(device);midiInClose(device);device=IntPtr.Zero;
        GC.KeepAlive(receive);
    }
    void Scan(bool force){
        var names=new List<string>();
        var next=new Dictionary<string,uint>();
        uint count=midiInGetNumDevs();
        for(uint i=0;i<count;i++){
            if(midiInGetDevCapsW((UIntPtr)i,out var c,(uint)Marshal.SizeOf<Caps>())!=0)continue;
            var name=c.name;
            for(int n=2;next.ContainsKey(name);n++)name=c.name+" ("+n+")";
            next[name]=i;names.Add(name);
        }
        var key=JsonSerializer.Serialize(names);
        if(!force&&key==signature)return;
        signature=key;
        if(selected!=""&&!next.ContainsKey(selected))Close();
        inputs.Clear();foreach(var pair in next)inputs.Add(pair.Key,pair.Value);
        Post(new{midi="ports",names});
    }
    public void Request(string text){
        if(text=="midi:list"){Scan(true);timer.Start();return;}
        if(text=="midi:stop"){timer.Stop();Close();return;}
        if(text=="midi:close"){Close();return;}
        if(!text.StartsWith("midi:open:",StringComparison.Ordinal))return;
        var id=text.Substring(10);
        Close();
        uint error=inputs.TryGetValue(id,out var index)?midiInOpen(out device,index,receive,(UIntPtr)epoch,0x30000):2;
        if(error==0){selected=id;error=midiInStart(device);}
        if(error!=0)Close();
        Post(new{midi="opened",id,error});
    }
    public void Dispose(){disposed=true;timer.Dispose();Close();}
}
