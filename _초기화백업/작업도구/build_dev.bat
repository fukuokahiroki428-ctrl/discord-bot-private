@echo off
rem Dev build: build_dev / HanishikiDev.exe / %APPDATA%\HanishikiDev. The live app runs from build_hanishiki - never build there while it runs.
call "D:\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul
set "QT_ROOT=D:\Qt\6.7.3\msvc2019_64"
set "PATH=%QT_ROOT%\bin;D:\BuildTools\Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin;D:\BuildTools\Common7\IDE\CommonExtensions\Microsoft\CMake\Ninja;%PATH%"
cd /d D:\Predormition-src\windows
if not exist build_dev\CMakeCache.txt (
  cmake -B build_dev -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_PREFIX_PATH="%QT_ROOT%" -DAPP_NAME=HanishikiDev -DAPP_DISPLAY_NAME=HanishikiDev -DAPP_ID=com.hanishiki.dev -DFETCHCONTENT_SOURCE_DIR_QXLSX=D:/Predormition-src/windows/build_local/_deps/qxlsx-src
  if errorlevel 1 exit /b 1
)
cmake --build build_dev -j 4 -- -k 0 %*
