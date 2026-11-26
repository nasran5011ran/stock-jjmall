# ==========================================================================
#  stock-jjmall : ตั้งค่าเครื่องพิมพ์ประจำเครื่อง (รันซ้ำได้ทุกเมื่อเพื่อเปลี่ยนเครื่องพิมพ์)
#
#  ติดตั้ง "JJ Mall Print Agent" ให้ทำงานอัตโนมัติเมื่อเปิดเครื่อง
#  แล้วเว็บจะส่งงานพิมพ์ไปเครื่องที่ถูกต้องเองโดยไม่ต้องเลือก:
#     ใบเสร็จ / สลิป (หน้าขาย, ประวัติบิล)  -> เครื่องพิมพ์สลิป แนวตั้ง
#     รายงาน / สต็อก / ใบตรวจนับ ฯลฯ        -> เครื่องพิมพ์ A4 แนวนอน
#  ใช้ Chrome/Edge ตามปกติได้เลย ไม่ต้องใช้ไอคอนพิเศษ
#
#  ตัวอย่างรันแบบไม่ถาม:
#    setup-printers.ps1 -ReceiptPrinter "XP-80" -A4Printer "SHARP MX-M452N PCL6"
# ==========================================================================
param(
  [string]$ReceiptPrinter,
  [string]$A4Printer
)
$ErrorActionPreference = 'Stop'

function Find-Browser {
  $candidates = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
  )
  foreach ($p in $candidates) { if ($p -and (Test-Path $p)) { return $p } }
  throw 'ไม่พบ Google Chrome หรือ Microsoft Edge ในเครื่องนี้'
}

function Select-Printer([string]$title, [string]$preset) {
  $printers = @(Get-Printer | Select-Object -ExpandProperty Name)
  if ($preset) {
    if ($printers -contains $preset) { return $preset }
    Write-Warning "ไม่พบเครื่องพิมพ์ชื่อ '$preset' กรุณาเลือกจากรายการ"
  }
  Write-Host ''
  Write-Host $title -ForegroundColor Cyan
  for ($i = 0; $i -lt $printers.Count; $i++) {
    Write-Host ('  [{0}] {1}' -f ($i + 1), $printers[$i])
  }
  do { $n = Read-Host 'พิมพ์หมายเลขเครื่องพิมพ์' }
  until ($n -match '^\d+$' -and [int]$n -ge 1 -and [int]$n -le $printers.Count)
  return $printers[[int]$n - 1]
}

function Stop-ProfileBrowser([string]$profileDir) {
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine -like "*$profileDir*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 500
}

# จำเครื่องพิมพ์ใน Chrome profile เฉพาะสำหรับงานพิมพ์ (print preview sticky settings)
function Set-ProfilePrinter([string]$profileDir, [string]$printer) {
  Stop-ProfileBrowser $profileDir
  $defDir = Join-Path $profileDir 'Default'
  New-Item -ItemType Directory -Force -Path $defDir | Out-Null
  $prefPath = Join-Path $defDir 'Preferences'

  $prefs = $null
  if (Test-Path $prefPath) {
    try { $prefs = Get-Content $prefPath -Raw -Encoding UTF8 | ConvertFrom-Json }
    catch { Copy-Item $prefPath "$prefPath.bak" -Force; $prefs = $null }
  }
  if (-not $prefs) { $prefs = [pscustomobject]@{} }

  $dest = [ordered]@{
    id = $printer; origin = 'local'; account = ''; capabilities = ''
    displayName = $printer; extensionId = ''; extensionName = ''
  }
  $appState = [ordered]@{
    version = 2
    recentDestinations = @($dest)
    isHeaderFooterEnabled = $false
  } | ConvertTo-Json -Depth 10 -Compress

  if (-not $prefs.PSObject.Properties['printing']) {
    $prefs | Add-Member -NotePropertyName printing -NotePropertyValue ([pscustomobject]@{})
  }
  if (-not $prefs.printing.PSObject.Properties['print_preview_sticky_settings']) {
    $prefs.printing | Add-Member -NotePropertyName print_preview_sticky_settings -NotePropertyValue ([pscustomobject]@{})
  }
  $prefs.printing.print_preview_sticky_settings |
    Add-Member -NotePropertyName appState -NotePropertyValue $appState -Force

  $json = $prefs | ConvertTo-Json -Depth 100 -Compress
  [IO.File]::WriteAllText($prefPath, $json, (New-Object Text.UTF8Encoding $false))
}

# ---------------------------------------------------------------------------
$browser = Find-Browser
$root = Join-Path $env:LOCALAPPDATA 'JJMallPOS'
New-Item -ItemType Directory -Force -Path $root | Out-Null
$receiptProfile = Join-Path $root 'Print-Receipt'
$a4Profile      = Join-Path $root 'Print-A4'

Write-Host '=== ตั้งค่าเครื่องพิมพ์ stock-jjmall ===' -ForegroundColor Green
Write-Host "เบราว์เซอร์ : $browser"

$receipt = Select-Printer '1) เลือกเครื่องพิมพ์ "ใบเสร็จ / สลิป" (แนวตั้ง)' $ReceiptPrinter
$a4      = Select-Printer '2) เลือกเครื่องพิมพ์ "A4" (รายงาน/สต็อก แนวนอน)' $A4Printer

# หยุด agent ตัวเก่า (ถ้ามี)
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.CommandLine -like '*print-agent.ps1*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

Set-ProfilePrinter $receiptProfile $receipt
Set-ProfilePrinter $a4Profile      $a4

$cfg = [ordered]@{
  browser = $browser
  receiptPrinter = $receipt; receiptProfile = $receiptProfile
  a4Printer = $a4; a4Profile = $a4Profile
} | ConvertTo-Json
[IO.File]::WriteAllText((Join-Path $root 'print-agent.json'), $cfg, (New-Object Text.UTF8Encoding $false))

# คัดลอก agent มาไว้ในเครื่อง + ตั้งให้เปิดอัตโนมัติตอนเข้า Windows
$agentLocal = Join-Path $root 'print-agent.ps1'
Copy-Item (Join-Path $PSScriptRoot 'print-agent.ps1') $agentLocal -Force
$psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$agentArgs = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$agentLocal`""
$startup = [Environment]::GetFolderPath('Startup')
$lnk = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $startup 'JJ Mall Print Agent.lnk'))
$lnk.TargetPath = $psExe
$lnk.Arguments = $agentArgs
$lnk.WindowStyle = 7
$lnk.Description = 'JJ Mall Print Agent'
$lnk.Save()

# ลบไอคอนแบบเก่า (ไม่จำเป็นแล้ว)
$desktop = [Environment]::GetFolderPath('Desktop')
Remove-Item (Join-Path $desktop 'JJ Mall POS - หน้าขาย (ใบเสร็จ).lnk'), (Join-Path $desktop 'JJ Mall รายงาน-สต็อก (A4).lnk') -Force -ErrorAction SilentlyContinue

Start-Process -FilePath $psExe -ArgumentList $agentArgs -WindowStyle Hidden
Start-Sleep -Seconds 2
try {
  $st = Invoke-RestMethod -Uri 'http://127.0.0.1:18089/status' -TimeoutSec 5
  Write-Host ''
  Write-Host 'เสร็จเรียบร้อย! Print Agent ทำงานแล้ว' -ForegroundColor Green
  Write-Host "  ใบเสร็จ -> $($st.receipt)"
  Write-Host "  A4      -> $($st.a4)"
  Write-Host 'ใช้ Chrome/Edge เปิดระบบตามปกติ กดพิมพ์แล้วจะออกเครื่องที่ถูกต้องเอง'
  Write-Host '(ครั้งแรก Chrome อาจถามสิทธิ์ "อุปกรณ์ในเครือข่าย/Local network" ให้กด อนุญาต)'
} catch {
  Write-Warning "Print Agent ยังไม่ตอบสนอง: $_"
}
