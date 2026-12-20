# 12. エラーハンドリング

## 12.1 HTTPエラー方針

| ケース | HTTP | Error code | ユーザー向け対応 |
|---|---:|---|---|
| 未対応形式 | 415 | `UNSUPPORTED_FILE_TYPE` | 対応形式を案内 |
| サイズ超過 | 413 | `FILE_TOO_LARGE` | 上限値を案内 |
| UTF-8でないアップロード | 422 | `INVALID_ENCODING` | UTF-8での保存を案内 |
| 重複文書 | 409 | `DUPLICATE_DOCUMENT` | 既存文書を案内 |
| 文書なし | 404 | `DOCUMENT_NOT_FOUND` | 一覧へ戻す |
| 取り込み元なし | 404 | `SOURCE_NOT_FOUND` | 設定の確認を案内 |
| 同期の多重実行 | 409 | `SYNC_IN_PROGRESS` | 完了を待つよう案内 |
| 取り込み中の操作 | 409 | `DOCUMENT_BUSY` | 完了後の再試行を案内 |
| 入力不正 | 422 | `VALIDATION_ERROR` | 対象フィールドを案内 |
| 不正なHost・Origin、必須ヘッダー欠落 | 400 / 403 | `FORBIDDEN_REQUEST` | 正しいURLから開き直すよう案内 |
| PostgreSQL利用不能 | 503 | `DATABASE_UNAVAILABLE` | 起動状態の確認を案内 |
| Qdrant利用不能 | 503 | `VECTOR_STORE_UNAVAILABLE` | 起動状態の確認を案内 |
| Ollama利用不能 | 503 | `OLLAMA_UNAVAILABLE` | 起動状態の確認を案内 |
| モデル未取得 | 503 | `MODEL_UNAVAILABLE` | 必要モデルを案内 |
| タイムアウト | 504 | `UPSTREAM_TIMEOUT` | 時間をおいて再試行 |
| 予期しない障害 | 500 | `INTERNAL_ERROR` | request_idを表示 |

検索結果なしは `200`。取り込み元が読めない場合は同期の `failed`、取り込み中の失敗は文書の `failed` と `error_message` で通知する。

## 12.2 ログ方針

- `pino` で構造化ログを標準出力へ出し、request_id、処理名、document_id、所要時間、エラー種別を含める。
- 質問全文、Chunk本文、文書本文は既定で出力しない。
- エラーは `cause` を保持して送出し、詳細はBackendログ、Frontendには安全なメッセージだけを返す。
- 未捕捉の例外はHonoの `onError` とジョブ実行部で捕捉し、記録する。
- OllamaやQdrantの呼び出しには `AbortSignal` でタイムアウトを設定する。
- 一時的な接続失敗の再試行は回数と待機時間に上限を設け、入力不正やモデル未取得は再試行しない。

## 12.3 整合性・回復

- 取り込み失敗時は部分登録のPointを文書IDで削除し、DBレコードは残して再試行可能にする。
- 削除は再実行しても安全な冪等処理にする。
- 起動時に `sources.yaml`（正規表現を含む）、保存ディレクトリ、Qdrant CollectionとEmbedding次元を検証する。
- 中断した処理の回復は9.6に従う。
