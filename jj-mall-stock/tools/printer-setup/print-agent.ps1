# ==========================================================================
#  JJ Mall Print Agent
#  Listens on http://127.0.0.1:18089 and prints pages sent by stock-jjmall
#  silently to the configured printer:
#     POST /print?kind=receipt  -> receipt printer (Chrome profile Print-Receipt)
#     POST /print?kind=a4       -> A4 printer      (Chrome profile Print-A4)
#  Config: %LOCALAPPDATA%\JJMallPOS\print-agent.json  (written by setup-printers.ps1)
# ==========================================================================
param([int]$Port = 18089)
$ErrorActionPreference = 'Continue'

$root = Join-Path $env:LOCALAPPDATA 'JJMallPOS'
$cfgPath = Join-Path $root 'print-agent.json'
$logPath = Join-Path $root 'print-agent.log'
function Log($m) { try { Add-Content -Path $logPath -Value ("{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $m) -Encoding UTF8 } catch {} }

# Only one agent at a time
$mutex = New-Object Threading.Mutex($false, 'Local\JJMallPrintAgent')
if (-not $mutex.WaitOne(0)) { exit }

$cfg = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
$listener = New-Object Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Start()
Log "Agent started on port $Port (receipt=$($cfg.receiptPrinter), a4=$($cfg.a4Printer))"

$jobs = [ordered]@{}
$utf8 = New-Object Text.UTF8Encoding $false

function Send($res, [int]$code, [string]$type, [string]$body) {
  $res.StatusCode = $code
  if ($type) { $res.ContentType = $type }
  if ($body) {
    $bytes = $utf8.GetBytes($body)
    $res.ContentLength64 = $bytes.Length
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
  }
}

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request; $res = $ctx.Response
  try {
    $res.Headers.Add('Access-Control-Allow-Origin', '*')
    $res.Headers.Add('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    $res.Headers.Add('Access-Control-Allow-Headers', '*')
    $res.Headers.Add('Access-Control-Allow-Private-Network', 'true')
    $path = $req.Url.AbsolutePath

    if ($req.HttpMethod -eq 'OPTIONS') { Send $res 204 $null $null }
    elseif ($req.HttpMethod -eq 'GET' -and $path -eq '/status') {
      Send $res 200 'application/json' ("{""ok"":true,""receipt"":""$($cfg.receiptPrinter)"",""a4"":""$($cfg.a4Printer)""}")
    }
    elseif ($req.HttpMethod -eq 'POST' -and $path -eq '/print') {
      $kind = if ($req.QueryString['kind'] -eq 'receipt') { 'receipt' } else { 'a4' }
      $reader = New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8)
      $html = $reader.ReadToEnd(); $reader.Close()

      $id = [guid]::NewGuid().ToString('N')
      $jobs[$id] = $html
      while ($jobs.Count -gt 20) { $jobs.RemoveAt(0) }

      $prof = if ($kind -eq 'receipt') { $cfg.receiptProfile } else { $cfg.a4Profile }
      $printer = if ($kind -eq 'receipt') { $cfg.receiptPrinter } else { $cfg.a4Printer }
      try { [IO.File]::WriteAllText((Join-Path $root "last-$kind.html"), $html, $utf8) } catch {}
      if ($kind -eq 'receipt') {
        # ใบเสร็จ: พิมพ์ทันทีไม่ต้องถาม (หน้าต่างซ่อนนอกจอ)
        $chromeArgs = @(
          "--user-data-dir=`"$prof`"", '--no-first-run', '--no-default-browser-check',
          '--kiosk-printing', '--window-position=-2400,-2400', '--window-size=900,700',
          "--app=http://127.0.0.1:$Port/job/$id"
        )
      } else {
        # A4: แสดงหน้าพรีวิว โดยเลือกเครื่องพิมพ์ A4 ไว้ให้แล้ว
        $chromeArgs = @(
          "--user-data-dir=`"$prof`"", '--no-first-run', '--no-default-browser-check',
          '--start-maximized', "--app=http://127.0.0.1:$Port/job/$id"
        )
      }
      # A4: ปิดหน้าต่างพรีวิวเก่าที่ค้างอยู่ก่อน (ให้หน้าต่างใหม่แสดงบนจอเสมอ)
      if ($kind -eq 'a4') {
        Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" |
          Where-Object { $_.CommandLine -and $_.CommandLine -like "*$prof*" } |
          ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        Start-Sleep -Milliseconds 300
      }
      $p = Start-Process -FilePath $cfg.browser -ArgumentList $chromeArgs -PassThru
      if ($kind -eq 'receipt') {
        # ปิดหน้าต่างใบเสร็จที่ซ่อนอยู่อัตโนมัติหลัง 20 วินาที (เผื่อ window.close ไม่ทำงาน)
        $killCmd = "Start-Sleep 20; Get-CimInstance Win32_Process -Filter `"Name='chrome.exe' OR Name='msedge.exe'`" | ? { `$_.CommandLine -like '*--app=http://127.0.0.1:$Port/job/$id*' } | % { Stop-Process -Id `$_.ProcessId -Force -EA SilentlyContinue }"
        Start-Process powershell -WindowStyle Hidden -ArgumentList @('-NoProfile', '-Command', $killCmd)
      }
      Log "Print $kind -> $printer ($([math]::Round($html.Length/1024))KB)"
      Send $res 200 'application/json' ("{""ok"":true,""printer"":""$printer""}")
    }
    elseif ($req.HttpMethod -eq 'GET' -and $path -like '/job/*') {
      $id = $path.Substring(5)
      if ($jobs.Contains($id)) { Send $res 200 'text/html; charset=utf-8' $jobs[$id] }
      else { Send $res 404 'text/plain' 'not found' }
    }
    else { Send $res 404 'text/plain' 'not found' }
  } catch {
    Log "Error: $_"
    try { Send $res 500 'text/plain' "$_" } catch {}
  } finally {
    try { $res.Close() } catch {}
  }
}
