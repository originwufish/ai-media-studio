"""AI Media Studio backend."""
import os

# 加载 .env 并设置输出目录（必须在 config 模块导入前）
_env_file = os.path.join(os.path.dirname(__file__), "..", ".env")
if os.path.isfile(_env_file):
    with open(_env_file, encoding="utf-8") as _f:
        for _line in _f:
            _line = _line.strip()
            if _line and not _line.startswith("#") and "=" in _line:
                _k, _v = _line.split("=", 1)
                os.environ.setdefault(_k.strip(), _v.strip())

os.environ.setdefault(
    "OUTPUT_DIR",
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "output")),
)
