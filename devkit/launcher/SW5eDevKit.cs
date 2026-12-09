// SW5eDevKit.exe: starts the Dev Kit's server (node devkit\server.mjs, hidden) if it is not running, opens it in its own
// Edge app window, and stops the server when that window closes. Built by install.ps1 with the C# compiler that comes with
// Windows (.NET Framework 4), so nothing is downloaded. The exe lives in <repo>\devkit\launcher\.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;

static class Launcher {
  const int Port = 5100;
  static string Url { get { return "http://127.0.0.1:" + Port + "/"; } }
  static string Data { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SW5eDevKit"); } }

  static bool Up() {
    try { using (var c = new TcpClient()) { var r = c.BeginConnect("127.0.0.1", Port, null, null); return r.AsyncWaitHandle.WaitOne(300) && c.Connected; } }
    catch { return false; }
  }

  static string Find(string exe) {
    foreach (var dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) {
      try { var p = Path.Combine(dir.Trim('"'), exe); if (File.Exists(p)) return p; } catch { }
    }
    return null;
  }

  static string Edge() {
    foreach (var pf in new[] { Environment.GetEnvironmentVariable("ProgramFiles(x86)"), Environment.GetEnvironmentVariable("ProgramFiles") }) {
      if (pf == null) continue;
      var p = Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe");
      if (File.Exists(p)) return p;
    }
    return null;
  }

  static void Fail(string text) { MessageBox.Show(text, "SW5e Dev Kit", MessageBoxButtons.OK, MessageBoxIcon.Warning); }

  [STAThread]
  static void Main() {
    string root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, @"..\.."));
    string server = Path.Combine(root, @"devkit\server.mjs");
    if (!File.Exists(server)) { Fail("The Dev Kit's files were not found next to this program:\n" + server); return; }
    Directory.CreateDirectory(Data);

    bool wasRunning = Up();
    Process node = null;
    if (!wasRunning) {
      string nodeExe = Find("node.exe");
      if (nodeExe == null) { Fail("Node.js was not found. Install Node.js (nodejs.org) and try again."); return; }
      var psi = new ProcessStartInfo(nodeExe, "\"" + server + "\"") { WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden };
      node = Process.Start(psi);
      for (int i = 0; i < 60 && !Up(); i++) { if (node.HasExited) break; Thread.Sleep(250); }
      if (!Up()) { Fail("The Dev Kit's server did not start. Its log is in\n" + Path.Combine(Data, "server.log")); return; }
    }

    string edge = Edge();
    if (edge == null) { Process.Start(Url); return; }
    var args = "--app=" + Url + " --user-data-dir=\"" + Path.Combine(Data, "edge") + "\" --window-size=1440,900 --no-first-run --no-default-browser-check";
    var started = DateTime.Now;
    var win = Process.Start(new ProcessStartInfo(edge, args) { UseShellExecute = false });
    if (wasRunning || win == null) return; // another launcher owns the server

    win.WaitForExit();
    // Edge may hand the window to an instance already open on this profile and exit at once: then keep the server
    if ((DateTime.Now - started).TotalSeconds < 4) return;
    try {
      string token = File.ReadAllText(Path.Combine(Data, "token")).Trim();
      using (var wc = new WebClient()) { wc.Headers["X-DevKit-Token"] = token; wc.Headers["Content-Type"] = "application/json"; wc.UploadString(Url + "api/quit", "{}"); }
    } catch {
      try { if (node != null && !node.HasExited) node.Kill(); } catch { }
    }
  }
}
