# 可信机器执行命令：知识备份与离线验收

> **术语澄清**：235 是当前 manifest 中的**全部数据文件总数**（含 audit、canonical、
> coverage、index、product、quarantine、reference、registry、research、state、
> upstream 各区），不是“235 份 Canonical”。验收报告必须如实表述。

## 前提

- 一台用户控制的可信机器（Linux 或 Windows + PowerShell 5.1+）
- Python 3.12、git 已安装
- 公开仓库已克隆到 `<PUBLIC>`（如 `/opt/tianji-knowledge-base`），且 `git status` 干净
- 有私有仓库读取权限（仅首次备份需要）

## 步骤1：创建受控知识目录（Linux）

```bash
# 只创建父目录；导出目标本身必须不存在（export_private_data 会自行创建）
if [ -e /secure/tianji-knowledge ]; then
  echo "ERROR: /secure/tianji-knowledge already exists, choose a new path"
  exit 1
fi
sudo mkdir -p /secure
sudo chmod 0700 /secure
sudo chown "$USER:$USER" /secure
```

## 步骤1：创建受控知识目录（Windows PowerShell）

```powershell
# 只创建父目录；导出目标本身必须不存在（export_private_data 会自行创建）
if (Test-Path C:\secure\tianji-knowledge) {
  Write-Error "C:\secure\tianji-knowledge already exists, choose a new path"
  exit 1
}
New-Item -ItemType Directory -Path C:\secure -Force | Out-Null
icacls C:\secure /inheritance:r | Out-Null
icacls C:\secure /grant:r "$env:USERNAME:(OI)(CI)F" | Out-Null
```

## 步骤2：从私有仓库导出知识快照（仅首次）

```bash
cd <PUBLIC>
# 确认公开仓库干净
git status --porcelain --untracked-files=all -- config src scripts tests schemas evals docs deploy web .github/workflows pyproject.toml
# 上条命令必须无输出，否则停止

python3 - <<'PYEOF'
from pathlib import Path
from scripts.private_data_snapshot import export_private_data
manifest = export_private_data(
    Path("/path/to/private-clone"),   # 私有仓库本地克隆（绝对路径）
    Path("/secure/tianji-knowledge"),  # 必须是不存在的目录
)
print(f"exported {manifest['file_count']} total data files, "
      f"{manifest['total_bytes']} bytes")
PYEOF
```

## 步骤3：验证快照并记录可信 manifest SHA256

```bash
python3 - <<'PYEOF'
from pathlib import Path
import hashlib, sys
sys.path.insert(0, "<PUBLIC>")
from scripts.private_data_snapshot import verify_private_data
snap = Path("/secure/tianji-knowledge")
m = verify_private_data(snap)
sha = hashlib.sha256(
    (snap / "private-data-manifest.json").read_bytes()).hexdigest()
print(f"verified {m['file_count']} files")
print(f"TRUSTED_MANIFEST_SHA256={sha}")
print("")
print("独立可信来源说明：")
print("此 SHA256 必须来自独立可信来源，而非快照自身。")
print("首次建立时：在可信机器上直接从私有数据源导出并验证后，")
print("将此 SHA256 记录在受控位置（如加密笔记或独立配置文件）。")
print("后续验收时：--trusted-manifest-sha256 使用该独立记录的值，")
print("验收工具会验证快照内 manifest 的 SHA256 与独立记录一致，")
print("防止伪造快照+清单对。")
PYEOF
```

## 步骤4：第二份独立备份 + 恢复演练

```bash
# 第二份备份放在独立受控位置（不同目录，推荐不同磁盘）
BACKUP2="/secure/tianji-knowledge-backup-$(date +%Y%m%d)"
if [ -e "$BACKUP2" ]; then echo "ERROR: $BACKUP2 exists"; exit 1; fi
cp -a /secure/tianji-knowledge "$BACKUP2"
chmod 0700 "$BACKUP2"

# 完整重新验证第二份备份
python3 - <<PYEOF
from pathlib import Path
import sys
sys.path.insert(0, "<PUBLIC>")
from scripts.private_data_snapshot import verify_private_data
m = verify_private_data(Path("$BACKUP2"))
print(f"backup2 verified: {m['file_count']} files")
PYEOF

# 恢复演练：从第二份备份恢复到临时目录并验证
RESTORE_TMP="$(mktemp -d)"
cp -a "$BACKUP2"/. "$RESTORE_TMP"/
python3 - <<PYEOF
from pathlib import Path
import sys
sys.path.insert(0, "<PUBLIC>")
from scripts.private_data_snapshot import verify_private_data
m = verify_private_data(Path("$RESTORE_TMP"))
print(f"restore drill passed: {m['file_count']} files")
PYEOF
rm -rf "$RESTORE_TMP"
echo "restore drill OK"
```

## 步骤4（Windows PowerShell）：第二份备份 + 恢复演练

```powershell
$Backup2 = "D:\secure\tianji-knowledge-backup-$(Get-Date -Format 'yyyyMMdd')"
if (Test-Path $Backup2) { Write-Error "$Backup2 exists"; exit 1 }
Copy-Item -Recurse -Path C:\secure\tianji-knowledge -Destination $Backup2
icacls $Backup2 /inheritance:r | Out-Null
icacls $Backup2 /grant:r "$env:USERNAME:(OI)(CI)F" | Out-Null

python -c "
from pathlib import Path
import sys
sys.path.insert(0, r'<PUBLIC>')
from scripts.private_data_snapshot import verify_private_data
m = verify_private_data(Path(r'$Backup2'))
print(f\"backup2 verified: {m['file_count']} files\")
"

$RestoreTmp = Join-Path $env:TEMP ("restore-" + (Get-Random))
Copy-Item -Recurse -Path "$Backup2\*" -Destination $RestoreTmp
python -c "
from pathlib import Path
import sys
sys.path.insert(0, r'<PUBLIC>')
from scripts.private_data_snapshot import verify_private_data
m = verify_private_data(Path(r'$RestoreTmp'))
print(f\"restore drill passed: {m['file_count']} files\")
"
Remove-Item -Recurse -Force $RestoreTmp
Write-Host "restore drill OK"
```

## 步骤5：运行离线验收（Linux）

```bash
cd <PUBLIC>
PUBLIC_SHA="ffb52c5812f8b44c11aef560e2c05f92bb97535d"  # 替换为实际 PR Head
TRUSTED_SHA="<步骤3记录的64位SHA256>"                    # 替换为实际值
python3 scripts/accept_offline.py \
  --public-code <PUBLIC> \
  --expected-sha "$PUBLIC_SHA" \
  --knowledge-snapshot /secure/tianji-knowledge \
  --trusted-manifest-sha256 "$TRUSTED_SHA" \
  --suite all \
  --mutex-lock /data/workspace/platform-deploy/cicd/retention.lock
```

统一互斥说明：手动验收与部署代理、清理共享同一把锁
（`$CICD/retention.lock`，默认即该路径，此处显式写出）。锁被占用
时验收直接失败退出（fail-closed），稍后重试。注意：#607 合并前
的旧版检出不含互斥代码，手动运行旧版脚本时不持锁——必须用
#607 合并后的检出运行本步骤，旧版检出、旧版验收脚本副本
（如机上历史 repro 目录下的拷贝）不得在部署代理可能运行清理
的时段手动执行验收。

## 步骤5（Windows PowerShell）

```powershell
cd <PUBLIC>
$PUBLIC_SHA = "ffb52c5812f8b44c11aef560e2c05f92bb97535d"
$TRUSTED_SHA = "<步骤3记录的64位SHA256>"
python scripts/accept_offline.py `
  --public-code <PUBLIC> `
  --expected-sha $PUBLIC_SHA `
  --knowledge-snapshot C:\secure\tianji-knowledge `
  --trusted-manifest-sha256 $TRUSTED_SHA `
  --suite all
```

## 成功标准

- 退出码 0
- 输出 JSON evidence 包含：`mode: offline-controlled`、`tool_version`、
  `public_sha`、`knowledge_manifest_sha256`（与可信值一致）、
  `test_reports`（各阶段模块数/测试数/失败数/跳过数）、`result: SUCCESS`
- 明确标注非 GitHub Actions

## 失败回滚

1. 私有仓库未删除，仍可作为数据源
2. 公开代码零改动（迁移分支可删除）
3. 恢复私有 Actions：移除 workflow 的 `paths` 限制或手动触发即可

## 已建可信机的日常独立复验（候选入口）

- [应用与浏览器受控验收入口](../../scripts/trusted_daily/README.md)：显式 `application-browser-guarded`，仅沿用已授权原可信机的应用和浏览器守卫，回执 `os_namespace_proof=false`；参数值在本机受控配置，不提交真实路径、PIN 或凭据。
- [严格系统隔离备选说明](../../scripts/trusted_daily/STRICT_NAMESPACE.md)：原机非特权 namespace 兼容检查失败，保留为明确独立候选，禁止自动降级、提权或绕开限制。
- 固定候选 `7a27d52440524910c20b0ffd6c89a75cd0e71ea0` 在原可信机短非 Git 临时根公开安全测试 40/40，通过单条命令执行代表性真实业务 29/29、2 次 HTTP200，应用及浏览器守卫计数零、退出0；正式 PR Head 与新的独立自助执行仍待复核。官方 `accept_offline.py --suite all`、已审算法/裁定及生产门禁不变。测试必须用非 Git 工作根；若临时目录本身位于 Git 根内，拒绝执行是预期保护，不应关闭该检查来通过测试。
