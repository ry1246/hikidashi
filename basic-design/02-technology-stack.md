# 2. 技術スタック

| レイヤー | 採用技術 | 用途 |
|---|---|---|
| Frontend | Nuxt / Vue / TypeScript | 画面、APIクライアント、画面内状態管理 |
| Backend | Node.js / TypeScript / Hono | REST API、ユースケース制御 |
| Validation | Zod | API入力、設定値の検証 |
| Workflow | 自作の軽量ワークフロー層 | 質問回答フローの制御 |
| LLM Runtime | Ollama | ローカルでのGeneration、Embedding |
| Vector DB | Qdrant（`@qdrant/js-client-rest`） | Chunkベクトルと検索用Payloadの保存 |
| Metadata DB | PostgreSQL | 文書メタデータ、同期履歴 |
| DB Access | Drizzle ORM / pg | 型付きクエリ |
| DB Migration | drizzle-kit | Schema管理 |
| 設定ファイル | yaml | `sources.yaml` の読み込み |
| ログ | pino | 構造化ログ |
| Infrastructure | Docker Compose | 起動と永続化 |
| Package Management | npm workspaces | 依存管理 |
| Test | Vitest、Honoの `app.request()`、Frontend test tools | 単体、API、スモークテスト |

Node.js標準機能で足りる処理（ファイル操作、ハッシュ、ジョブの実行）には外部ライブラリを追加しない。ライブラリとコンテナイメージは互換性のある安定版を選び、バージョンを固定する（`latest` タグは使わない）。
