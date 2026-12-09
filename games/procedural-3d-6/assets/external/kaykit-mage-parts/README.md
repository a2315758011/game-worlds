# KayKit Mage — 原始 GLB 分块

`part-01.bin` 至 `part-06.bin` 是原始 `Mage.glb` 的连续二进制切片，按文件名顺序拼接后得到 3,589,240 bytes 的原始 GLB。游戏运行时会并行读取并在内存中合并，不需要手动处理。

如需还原独立 GLB，运行上级目录的 `reassemble-kaykit-mage.ps1`；脚本会校验原始 SHA-256。不要单独修改或重新排序分块。
