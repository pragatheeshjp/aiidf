#!/usr/bin/env node
// Notification hook: shows a desktop notification when Claude Code waits for the developer
// (a question, a permission prompt, or idle input), so long runs do not sit unnoticed.
// Never blocks and never fails the session: any error is ignored.
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";

let message = "Claude Code is waiting for you";
try {
  const input = JSON.parse(readFileSync(0, "utf8"));
  if (input.message) message = String(input.message).slice(0, 200);
} catch {}

// The text goes through an environment variable, never into the command line.
const env = { ...process.env, AIIDF_NOTIFY_TEXT: message };
const detached = { detached: true, stdio: "ignore", env, windowsHide: true };
try {
  let child;
  if (process.platform === "win32") {
    const ps = "Add-Type -AssemblyName System.Windows.Forms; $n = New-Object System.Windows.Forms.NotifyIcon; " +
      "$n.Icon = [System.Drawing.SystemIcons]::Information; $n.Visible = $true; " +
      "$n.ShowBalloonTip(10000, 'Claude Code', $env:AIIDF_NOTIFY_TEXT, 'Info'); Start-Sleep -Seconds 8; $n.Dispose()";
    child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], detached);
  } else if (process.platform === "darwin") {
    child = spawn("osascript", ["-e", 'display notification (system attribute "AIIDF_NOTIFY_TEXT") with title "Claude Code"'], detached);
  } else {
    child = spawn("notify-send", ["Claude Code", message], detached);
  }
  child.on("error", () => {});
  child.unref();
} catch {}
process.exit(0);
