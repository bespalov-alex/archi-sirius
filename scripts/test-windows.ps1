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
$results = New-Item -ItemType Directory "$root/test-results"
icacls $results.FullName /grant "*${sid}:(OI)(CI)M" | Out-Null
@'
$ErrorActionPreference = 'Stop'
$env:LOCALAPPDATA = [Environment]::GetFolderPath('LocalApplicationData')
$data = Join-Path $env:LOCALAPPDATA 'Archi Sirius'
$result = Join-Path $PSScriptRoot 'test-results'
whoami | Set-Content "$result/account"
$data | Set-Content "$result/profile"
try {
    $app = Start-Process "$PSScriptRoot/Archi Sirius/Archi Sirius.exe" -ArgumentList '--verify' -PassThru
    if (!$app.WaitForExit(180000)) { throw "Launcher timed out" }
    if ($app.ExitCode -ne 0) { throw "Launcher returned $($app.ExitCode)" }
    if (!(Test-Path "$data/postgres-17/PG_VERSION") -or (Test-Path "$data/postgres-17/postmaster.pid")) { throw 'Database initialization or shutdown failed' }
    Get-Content "$data/web-port" | Set-Content "$result/port"
} catch {
    $_ | Out-String | Set-Content "$result/error"
    exit 1
}
'@ | Set-Content "$root/verify.ps1"
$credential = [pscredential]::new("$env:COMPUTERNAME\$user", (ConvertTo-SecureString $password -AsPlainText -Force))
try {
    Start-Service seclogon
    foreach ($pass in 1,2) {
        $proc = Start-Process "$env:SystemRoot/System32/WindowsPowerShell/v1.0/powershell.exe" -Credential $credential -LoadUserProfile -WorkingDirectory $root -ArgumentList ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + "$root/verify.ps1" + '"') -PassThru
        if (!$proc.WaitForExit(240000) -or $proc.ExitCode -ne 0) { throw "Standard-user verification failed on pass $pass" }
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
    Remove-LocalUser $user
}
