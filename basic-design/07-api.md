# 7. API一覧

Base pathは `/api/v1`、入出力はJSON、ファイルアップロードのみ `multipart/form-data` とする。日時はUTCのISO 8601形式、IDはUUID文字列とする（取り込み元IDは `sources.yaml` の `id`）。

## 7.1 エンドポイント

| Method | Path | 概要 | 主な成功応答 |
|---|---|---|---|
| `GET` | `/sources` | 取り込み元と最終同期結果 | `200` |
| `POST` | `/sources/{source_id}/sync` | 同期の予約 | `202` |
| `GET` | `/sources/{source_id}/syncs` | 同期履歴 | `200` |
| `POST` | `/documents` | アップロードと取り込み予約 | `202` |
| `GET` | `/documents` | 文書一覧 | `200` |
| `GET` | `/documents/{document_id}` | 文書詳細 | `200` |
| `DELETE` | `/documents/{document_id}` | 文書と関連Chunkの削除 | `204` |
| `POST` | `/documents/{document_id}/reindex` | 再取り込み予約 | `202` |
| `POST` | `/chat` | 質問回答 | `200` |
| `GET` | `/health` | システム状態 | `200` / `503` |
| `GET` | `/settings` | 設定値の参照 | `200` |

状態を変更する `POST` / `DELETE` には、ヘッダー `X-Requested-With: rag-frontend` を必須とする（13.1）。

## 7.2 主要Schema

### Sources

```json
{
  "items": [
    {
      "id": "atcoder",
      "collection": "competitive",
      "document_count": 0,
      "last_sync": null
    }
  ]
}
```

`last_sync` と同期履歴の要素は次の形とする。

```json
{
  "id": "sync-uuid",
  "status": "completed",
  "added_count": 3,
  "updated_count": 1,
  "deleted_count": 0,
  "failed_count": 0,
  "error_message": null,
  "started_at": "2026-12-20T01:00:00Z",
  "finished_at": "2026-12-20T01:00:20Z"
}
```

- `POST /sync` は実行中の同期履歴を返す。同じ取り込み元が同期中なら `409 SYNC_IN_PROGRESS`。
- コンテナ内の絶対パスは返さない。

### 文書

アップロードのRequestは `file`（必須。`.md` `.txt` `.ts` `.js` `.py`）と `collection`（必須）。

```json
{
  "id": "document-uuid",
  "source_id": "atcoder",
  "relative_path": "acc/ts/abc415/a/main.ts",
  "collection": "competitive",
  "file_type": "ts",
  "language": "typescript",
  "title": "main.ts",
  "problem_id": "abc415_a",
  "tags": [],
  "status": "completed",
  "chunk_count": 1,
  "error_message": null,
  "created_at": "2026-12-20T01:00:00Z",
  "updated_at": "2026-12-20T01:00:00Z"
}
```

- 同一内容のアップロード済み文書がある場合は `409 DUPLICATE_DOCUMENT` とし、既存文書IDを返す。
- 一覧は `GET /documents?limit=50&offset=0&collection=&source_id=&status=`。応答は `items`、`total`、`limit`、`offset`。並び順は `created_at DESC`。
- 詳細は、可能なら抽出テキストのプレビューを加える。

### Chat

```json
{
  "question": "区間の最小値を何度も求める問題、前にどう実装した？",
  "top_k": 5,
  "collections": ["competitive"],
  "languages": ["typescript"]
}
```

```json
{
  "answer": "abc999_e でセグメント木を実装しています。…",
  "sources": [
    {
      "document_id": "document-uuid",
      "chunk_id": "chunk-uuid",
      "collection": "competitive",
      "path": "acc/ts/abc999/e/main.ts",
      "line_start": 1,
      "line_end": 58,
      "problem_id": "abc999_e",
      "heading": null,
      "text": "class SegTree { ... }",
      "score": 0.82
    }
  ],
  "model": "configured-model"
}
```

- `question` は空白のみを禁止し、最大長を制限する。
- `top_k`、`collections`、`languages` は任意。未指定時の `top_k` は設定値、絞り込みはなし。`top_k` には上限を設ける。
- 根拠がない場合も `200` とし、回答不能を示す `answer` と空の `sources` を返す。
- `sources` はLLMに生成させず、検索結果から構築する。

### Health

```json
{
  "status": "healthy",
  "components": {
    "postgresql": { "status": "healthy" },
    "qdrant": { "status": "healthy" },
    "ollama": { "status": "healthy" }
  }
}
```

必須依存先が利用不能なら `503`。秘密情報や内部パスは含めない。

### Settings

```json
{
  "llm_model": "configured-llm-model",
  "embedding_model": "configured-embedding-model",
  "embedding_dimension": 1024,
  "top_k_default": 5,
  "top_k_max": 20,
  "retrieval_score_threshold": 0.5,
  "chunk_size": 800,
  "chunk_overlap": 100,
  "max_file_size_bytes": 1048576,
  "supported_file_types": ["md", "txt", "ts", "js", "py"]
}
```

値は例。接続先、DB接続文字列、内部パスは返さない。

## 7.3 共通エラー形式

```json
{
  "error": {
    "code": "DUPLICATE_DOCUMENT",
    "message": "同じ内容の文書が既に登録されています。",
    "details": { "document_id": "existing-document-uuid" },
    "request_id": "request-uuid"
  }
}
```

`code` は分岐に使える安定した識別子、`message` はユーザー向け日本語とする。
