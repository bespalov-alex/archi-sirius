param([Parameter(Mandatory)][string]$Zip)
$ErrorActionPreference = 'Stop'
$root = 'C:\Archi Sirius test'
Expand-Archive -LiteralPath $Zip -DestinationPath $root
$user = 'ArchiPortableTest'
$password = 'As!' + [guid]::NewGuid().ToString()
New-LocalUser -Name $user -Password (ConvertTo-SecureString $password -AsPlainText -Force) | Out-Null
$users = Get-LocalGroup -SID 'S-1-5-32-545'
if (!(Get-LocalGroupMember $users | Where-Object Name -like "*\$user")) { Add-LocalGroupMember $users $user }
$admins = Get-LocalGroup -SID 'S-1-5-32-544'
if (Get-LocalGroupMember $admins | Where-Object Name -like "*\$user") { throw 'Test account must be a standard user' }
$sid = (Get-LocalUser $user).SID.Value
icacls $root /grant "*${sid}:(OI)(CI)RX" | Out-Null
if ($LASTEXITCODE) { throw "Cannot grant the test account read access" }
$results = New-Item -ItemType Directory "$root/test-results"
icacls $results.FullName /grant "*${sid}:(OI)(CI)M" | Out-Null
@'
$ErrorActionPreference = 'Stop'
$env:LOCALAPPDATA = [Environment]::GetFolderPath('LocalApplicationData')
$data = Join-Path $env:LOCALAPPDATA 'Archi Sirius'
$root = 'C:\Archi Sirius test'
$result = Join-Path $root 'test-results'
whoami | Set-Content "$result/account"
$data | Set-Content "$result/profile"
try {
    $app = Start-Process "$root/Archi Sirius/Archi Sirius.exe" -ArgumentList '--verify' -PassThru
    if (!$app.WaitForExit(180000)) { throw "Launcher timed out" }
    if ($app.ExitCode -ne 0) { throw "Launcher returned $($app.ExitCode)" }
    if (!(Test-Path "$data/postgres-17/PG_VERSION") -or (Test-Path "$data/postgres-17/postmaster.pid")) { throw 'Database initialization or shutdown failed' }
    Get-Content "$data/web-port" | Set-Content "$result/port"
} catch {
    $_ | Out-String | Set-Content "$result/error"
    exit 1
}
'@ | Set-Content C:\verify-archi.ps1
$psExec = "$env:RUNNER_TEMP/PsExec64.exe"
Invoke-WebRequest 'https://download.sysinternals.com/files/PSTools.zip' -OutFile "$env:RUNNER_TEMP/pstools.zip"
7z e -y "$env:RUNNER_TEMP/pstools.zip" PsExec64.exe "-o$env:RUNNER_TEMP" | Out-Null
$signature = Get-AuthenticodeSignature $psExec
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notlike '*O=Microsoft Corporation*') { throw 'Invalid PsExec signature' }
Write-Output "::add-mask::$password"
try {
    foreach ($pass in 1,2) {
        & $psExec -accepteula -nobanner -u "$env:COMPUTERNAME\$user" -p $password -w $root "$env:SystemRoot/System32/WindowsPowerShell/v1.0/powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File C:\verify-archi.ps1
        if ($LASTEXITCODE -ne 0) { throw "Standard-user verification returned $LASTEXITCODE on pass $pass" }
        $account = Get-Content "$results/account"
        if ($account -ne "$env:COMPUTERNAME\$user") { throw "Unexpected test account $account" }
        $port = Get-Content "$results/port"
        if ($pass -eq 1) { $webPort = $port } elseif ($webPort -ne $port) { throw 'Browser origin changed' }
        Write-Host "Verified launch and shutdown as $account (pass $pass)"
    }
} catch {
    Get-ChildItem $results -File | ForEach-Object { Get-Content $_ }
    if (Test-Path "$results/profile") {
        Get-ChildItem (Get-Content "$results/profile") -Filter '*.log' -ErrorAction SilentlyContinue | ForEach-Object { Get-Content $_ -Tail 60 }
    }
    throw
} finally {
    Remove-Item C:\verify-archi.ps1
    Remove-LocalUser $user
}
