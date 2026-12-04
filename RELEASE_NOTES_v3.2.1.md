# Cube Rack Studio V3.2.1

公開日: 2026-12-04  
チャネル: prod  
ベース: V3.2.0 (`5b6f6d2` / main merge `37c767e`)

## 修正内容

- 長さ変更時の基準 JB の位置ずれを修正
- 平行 BEAM の連動不良・斜め化を修正
- BEAM の a/b 方向に依存しない MIN/MAX 基準の面シフト
- Undo / Redo 後の長さ変更を正常化
- 関連する回帰テストを追加・更新

## 維持

- V3.2.0 で公開済みの全機能を維持
- 保存データスキーマは変更なし
- 価格・重量データは変更なし

## ロールバック先

- 本番 Deploy ID: `6b1109e3bc5a453e79137741`（V3.2.0）
- URL: https://cuberack-studio-v3.netlify.app/
