using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;
class Simon {
  [STAThread] static void Main() {
    try {
      var dir=AppDomain.CurrentDomain.BaseDirectory;
      var node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs","node.exe");
      var host=new ProcessStartInfo(node,"server.mjs"){WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true};
      var key=Environment.GetEnvironmentVariable("OPENAI_API_KEY",EnvironmentVariableTarget.User);
      if(!String.IsNullOrWhiteSpace(key)) host.EnvironmentVariables["OPENAI_API_KEY"]=key;
      var process=Process.Start(host);
      if(!process.WaitForExit(1800))return;
    }catch(Exception){}
    MessageBox.Show("Luna could not start. Opening offline SIMON.");
    Process.Start(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"SIMON.html"));
  }
}