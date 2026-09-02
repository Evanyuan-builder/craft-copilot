#!/usr/bin/env bash
# 打 Windows 内网离线包：双击 启动.bat 就跑，不联网、不装任何东西、不要管理员权限。
# 用途：给阿讯（SKF 工艺工程师）拿到公司内网，让同事在办公电脑上测试。
# 用法：./pack-win.sh
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
OUT="$HOME/code/_dist/craft-win-build"
PKG="$OUT/工艺智能助理_内网版"
NODE_VER="v22.19.0"          # 跟目标机一致的 LTS；Next 16 要求 >=18.18
NODE_EXE="$OUT/node.exe"

mkdir -p "$OUT"

# ── 1. Node 运行时（自带，绝不依赖客户机器上的 node）─────────────
if [ ! -f "$NODE_EXE" ]; then
  echo "▸ 下载 Windows Node $NODE_VER ..."
  curl -fL --connect-timeout 20 --max-time 900 -o "$NODE_EXE" \
    "https://nodejs.org/dist/$NODE_VER/win-x64/node.exe"
fi
file "$NODE_EXE" | grep -q "MS Windows" || { echo "✗ node.exe 不是 Windows 可执行文件"; exit 1; }

# ── 2. Prisma 客户端（必须含 windows 引擎）───────────────────────
echo "▸ prisma generate ..."
cd "$SRC"
npx prisma generate >/dev/null
[ -f node_modules/.prisma/client/query_engine-windows.dll.node ] \
  || { echo "✗ 缺 windows 查询引擎，检查 schema.prisma 的 binaryTargets 是否含 \"windows\""; exit 1; }

# ── 3. build（不设 NEXT_BASE_PATH，走根路径；子路径部署才需要它）──
echo "▸ next build ..."
npm run build >/dev/null

# ── 4. 组装 ──────────────────────────────────────────────────────
echo "▸ 组装 ..."
rm -rf "$PKG"
mkdir -p "$PKG/app" "$PKG/data" "$PKG/runtime"
cp -R "$SRC/.next/standalone/." "$PKG/app/"
cp "$SRC/db/custom.db" "$PKG/data/custom.db"
cp "$NODE_EXE" "$PKG/runtime/node.exe"

cat > "$PKG/app/.env" <<'ENVEOF'
DATABASE_URL=file:../data/custom.db
LLM_BASE_URL=
LLM_API_KEY=
ENVEOF

# ── 5. 🔴 解符号链接（不做这步 Windows 上所有 API 全 500）────────
# next build 会在 .next/node_modules/@prisma/ 下生成一个指向真实 client 的软链，
# macOS 打包原样保留，到 Windows 解压后成为废链接：
#   Failed to load external module @prisma/client-xxx: EPERM: operation not permitted, stat ...
# 首页是静态的照样 200，只有打 API 才暴露 —— 在 Mac 上永远测不出来。
echo "▸ 解符号链接 ..."
while IFS= read -r link; do
  [ -z "$link" ] && continue
  target="$(cd "$(dirname "$link")" && cd "$(dirname "$(readlink "$link")")" && pwd)/$(basename "$(readlink "$link")")"
  rm -rf "$link"
  cp -R "$target" "$link"
  echo "   解开: ${link#$PKG/}"
done < <(find "$PKG" -type l)

LEFT=$(find "$PKG" -type l | wc -l | tr -d ' ')
[ "$LEFT" = "0" ] || { echo "✗ 仍有 $LEFT 个符号链接没解开"; exit 1; }

# ── 6. 启动脚本（GBK，否则 cmd 里中文乱码）+ 说明（UTF-8 BOM）──
python3 - "$PKG" <<'PYEOF'
import os, sys
PKG = sys.argv[1]
bat = r'''@echo off
chcp 65001 >nul
title 工艺智能助理

cd /d "%~dp0app"

rem 数据库用绝对路径，反斜杠换正斜杠（Prisma 的 file: URL 要求）
set "PKGDIR=%~dp0"
set "PKGDIR=%PKGDIR:\=/%"
set "DATABASE_URL=file:%PKGDIR%data/custom.db"

set "PORT=3000"
set "HOSTNAME=127.0.0.1"
set "NODE_ENV=production"

echo.
echo   工艺智能助理 正在启动...
echo   启动后浏览器会自动打开，如果没开，手动访问： http://127.0.0.1:3000
echo   用完直接关掉这个黑窗口就是退出。
echo.

start "" /b cmd /c "timeout /t 4 >nul & start """" http://127.0.0.1:3000"

rem 用包内自带的 node，不使用系统安装的 node
"%~dp0runtime\node.exe" server.js

echo.
echo   服务已退出。如果上面有红色报错，把整个窗口截图发回来。
pause
'''
readme = '''工艺智能助理 · 内网离线版

【怎么用】
双击「启动.bat」，等几秒浏览器会自动打开。
用完直接关掉那个黑窗口就是退出。

【需要装什么吗】
不需要。Node 运行时已经打包在 runtime 文件夹里，
不联网、不装任何东西、不改注册表，也不需要管理员权限。

【放在哪】
整个文件夹随便放，桌面、D 盘都行，路径别带空格最保险。
换台电脑就把整个文件夹拷过去，一样能跑。

【数据存哪】
data\\custom.db 这一个文件，就是全部数据。
备份就是拷贝它，换机器把它带上数据就跟着走。

【AI 问答那一格】
内网连不到外面的模型，所以 AI 回答走的是预置内容，
界面和流程完整，但答案不是模型现场生成的。
如果你们内网有自己的模型服务，把地址给我，我接上就是完整体验。

【端口占用了怎么办】
如果提示 3000 端口被占用，用记事本打开「启动.bat」，
把 set "PORT=3000" 改成 3001，保存再双击。

【出问题】
黑窗口里的报错整个截图发回来即可。
'''
open(os.path.join(PKG, '启动.bat'), 'wb').write(bat.replace('\n', '\r\n').encode('gbk'))
open(os.path.join(PKG, '使用说明.txt'), 'wb').write(b'\xef\xbb\xbf' + readme.replace('\n', '\r\n').encode('utf-8'))
PYEOF

# ── 7. 打包（用 tar 不用 zip：macOS 的 zip 中文名在 Windows 会乱码）──
cd "$OUT"
rm -f pkg.tar.gz
COPYFILE_DISABLE=1 tar -czf pkg.tar.gz "$(basename "$PKG")"

echo
echo "✅ 完成"
echo "   目录: $PKG  ($(du -sh "$PKG" | cut -f1))"
echo "   压缩: $OUT/pkg.tar.gz  ($(du -sh pkg.tar.gz | cut -f1))"
echo
echo "⚠️  必须在真 Windows 上验证，Mac 上测不出符号链接那个坑："
echo "   1) 解压后确认符号链接残留为 0"
echo "   2) 走 启动.bat 启动（不要手工设环境变量）"
echo "   3) 打一个真查数据库的 API（/api/stats），只测首页等于没测"
