param([Parameter(Mandatory)][string]$Server, [Parameter(Mandatory)][string]$Output)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$build = Join-Path $env:RUNNER_TEMP 'win-build'
$inputDir = Join-Path $build 'input'
New-Item -ItemType Directory -Force $inputDir,"$build/classes",$Output | Out-Null
& "$env:JAVA_HOME/bin/javac" -d "$build/classes" windows/Launcher.java
& "$env:JAVA_HOME/bin/jar" --create --file "$inputDir/launcher.jar" -C "$build/classes" .
& "$env:JAVA_HOME/bin/jlink" --add-modules ALL-MODULE-PATH --strip-debug --no-header-files --no-man-pages --output "$build/runtime"
& "$env:JAVA_HOME/bin/jpackage" --type app-image --name 'Archi Sirius' --input $inputDir --main-jar launcher.jar --main-class Launcher --runtime-image "$build/runtime" --dest $build
$app = "$build/Archi Sirius"
New-Item -ItemType Directory "$app/postgres","$app/server" | Out-Null
Copy-Item -Recurse "$Server/BOOT-INF" "$app/server"
Copy-Item THIRD_PARTY.md $app
$pg = 'embedded-postgres-binaries-windows-amd64'
$version = '17.11.0'
Invoke-WebRequest "https://repo.maven.apache.org/maven2/io/zonky/test/postgres/$pg/$version/$pg-$version.jar" -OutFile "$build/pg.jar"
if ((Get-FileHash "$build/pg.jar").Hash -ne '98040fae18dd9633ff95932125b0cecf0a45a1a9312e216e2a33ad03a31d4251') { throw 'PostgreSQL checksum mismatch' }
tar -xf "$build/pg.jar" -C $build postgres-windows-x86_64.txz
tar -xf "$build/postgres-windows-x86_64.txz" -C "$app/postgres"
# Ship the MSVC runtime alongside PostgreSQL on machines without the redistributable installer.
$crt = Get-ChildItem "${env:ProgramFiles}/Microsoft Visual Studio/2022/*/VC/Redist/MSVC/*/x64/Microsoft.VC143.CRT" -Directory | Sort-Object FullName -Descending | Select-Object -First 1
if (!$crt) { throw 'Visual C++ runtime missing' }
Copy-Item "$($crt.FullName)/*.dll" "$app/postgres/bin"
tar -a -cf "$Output/Archi-Sirius-Windows-x64.zip" -C $build 'Archi Sirius'
