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
$action = New-ScheduledTaskAction -Execute "$root\Archi Sirius\Archi Sirius.exe" -Argument '--verify'
$task = 'Verify portable Archi Sirius'
try {
    Register-ScheduledTask -TaskName $task -Action $action -User "$env:COMPUTERNAME\$user" -Password $password -RunLevel Limited | Out-Null
    foreach ($pass in 1,2) {
        $previous = (Get-ScheduledTaskInfo $task).LastRunTime
        Start-ScheduledTask $task
        $deadline = (Get-Date).AddMinutes(5)
        do {
            Start-Sleep 2
            $info = Get-ScheduledTaskInfo $task
            if ((Get-Date) -gt $deadline) { throw "Startup timed out on pass $pass" }
        } while ($info.LastRunTime -le $previous -or (Get-ScheduledTask $task).State -ne 'Ready')
        if ($info.LastTaskResult -ne 0) { throw "Standard-user launch returned $($info.LastTaskResult)" }
        $data = "C:\Users\$user\AppData\Local\Archi Sirius"
        if (!(Test-Path "$data\postgres-17\PG_VERSION") -or (Test-Path "$data\postgres-17\postmaster.pid")) { throw 'Database initialization or shutdown failed' }
        if ($pass -eq 1) { $webPort = Get-Content "$data\web-port" }
        elseif ($webPort -ne (Get-Content "$data\web-port")) { throw 'Browser origin changed' }
    }
} catch {
    Get-ChildItem "C:\Users\$user*\AppData\Local\Archi Sirius\*.log" -ErrorAction SilentlyContinue | ForEach-Object { Get-Content $_ -Tail 50 }
    throw
} finally {
    Unregister-ScheduledTask $task -Confirm:$false -ErrorAction SilentlyContinue
    Remove-LocalUser $user
}
