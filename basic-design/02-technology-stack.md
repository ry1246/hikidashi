# 2. 技術スタック

| レイヤー | 採用技術 | 用途 |
|---|---|---|
| Frontend | Nuxt / Vue / TypeScript | 画面、APIクライアント、画面内状態管理 |
| Backend | Go / 標準ライブラリ `net/http` | REST API、ユースケース制御 |
| Validation | Goのstructと明示的な検証関数 | API入力、設定値の検証 |
| Workflow | 自作の軽量ワークフロー層 | 質問回答フローの制御 |
| LLM Runtime | Ollama | ローカルでのGeneration、Embedding |
| Vector DB | Qdrant（公式Goクライアント） | Chunkベクトルと検索用Payloadの保存 |
| Metadata DB | PostgreSQL | 文書メタデータ、同期履歴 |
| DB Access | pgx / sqlc | 型付きクエリ |
| DB Migration | SQLファイルによるMigrationツール | Schema管理 |
| 設定ファイル | YAMLパーサー | `sources.yaml` の読み込み |
| ログ | `log/slog` | 構造化ログ |
| Infrastructure | Docker Compose | 起動と永続化 |
| Package Management | Go Modules / npm | 依存管理 |
| Test | `go test`、`net/http/httptest`、Frontend test tools | 単体、API、スモークテスト |

標準ライブラリで足りる処理（HTTPルーティング、JSON、ログ）には外部ライブラリを追加しない。ライブラリとコンテナイメージは互換性のある安定版を選び、バージョンを固定する（`latest` タグは使わない）。
