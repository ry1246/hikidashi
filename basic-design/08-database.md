# 8. DB設計

## 8.1 PostgreSQL: `documents`

| Column | Type | Null | 制約・説明 |
|---|---|---|---|
| `id` | UUID | No | PK |
| `source_id` | VARCHAR(64) | No | 取り込み元ID。アップロードは `upload` |
| `relative_path` | TEXT | No | 取り込み元ルートからの相対パス。アップロードは `{id}/{ファイル名}` |
| `collection` | VARCHAR(32) | No | `competitive` / `projects` |
| `file_type` | VARCHAR(16) | No | `md` / `txt` / `ts` / `js` / `py` |
| `language` | VARCHAR(16) | No | `typescript` / `javascript` / `python` / `markdown` / `text` |
| `title` | VARCHAR(255) | No | 最初の見出し、なければファイル名 |
| `problem_id` | VARCHAR(64) | Yes | 競プロのみ |
| `tags` | TEXT[] | No | 既定値は空配列 |
| `file_path` | TEXT | Yes | アップロードの保存先。同期ファイルはNULL。APIに出さない |
| `content_hash` | CHAR(64) | No | SHA-256 |
| `status` | VARCHAR(16) | No | `pending` / `processing` / `completed` / `failed` |
| `chunk_count` | INTEGER | No | 既定値0、0以上 |
| `error_message` | TEXT | Yes | 失敗理由の要約 |
| `created_at` | TIMESTAMPTZ | No | 作成日時 |
| `updated_at` | TIMESTAMPTZ | No | 更新日時 |

制約・Index:

- `UNIQUE (source_id, relative_path)`
- `UNIQUE (content_hash) WHERE source_id = 'upload'`：アップロードの重複防止。同期ファイルは同じ内容が複数あってよい
- `(collection)`、`(status)`、`(created_at DESC)` のIndex

状態遷移:

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> processing: 取り込み開始
    processing --> completed: 全Chunk登録成功
    processing --> failed: 解析・Embedding・登録失敗
    failed --> pending: 再取り込み
    completed --> pending: 再取り込み・内容の変更
```

`pending` / `processing` の文書への削除・再取り込みは `409 DOCUMENT_BUSY` とする。状態の確認と遷移は条件付きUPDATE1文で行い、更新0件なら `409` とする。

## 8.2 PostgreSQL: `source_syncs`

| Column | Type | Null | 説明 |
|---|---|---|---|
| `id` | UUID | No | PK |
| `source_id` | VARCHAR(64) | No | 取り込み元ID |
| `status` | VARCHAR(16) | No | `running` / `completed` / `failed` |
| `added_count` | INTEGER | No | 追加件数 |
| `updated_count` | INTEGER | No | 更新件数 |
| `deleted_count` | INTEGER | No | 削除件数 |
| `failed_count` | INTEGER | No | 失敗件数 |
| `error_message` | TEXT | Yes | 同期全体の失敗理由 |
| `started_at` | TIMESTAMPTZ | No | 開始日時 |
| `finished_at` | TIMESTAMPTZ | Yes | 終了日時 |

`UNIQUE (source_id) WHERE status = 'running'` により多重実行を防ぐ。

## 8.3 Qdrant: `knowledge_chunks`

- 1 Point = 1 Chunk。知識の「コレクション」はPayloadの項目であり、QdrantのCollectionは1つ。
- DistanceはEmbeddingモデルの推奨（初期候補はCosine）、次元数はモデルの出力と一致させる。
- Point IDは `document_id` と `chunk_index` から決定的に生成するUUIDとする。
- Payload: `document_id`、`chunk_index`、`collection`、`source_id`、`path`、`language`、`problem_id`、`tags`、`title`、`heading`、`line_start`、`line_end`、`text`
- Payload index: `collection`、`language`、`problem_id`、`document_id`、`chunk_index`
- Embeddingモデルを変更する場合は既存Pointと混在させず、Collectionを作り直して全件再取り込みする。

## 8.4 ファイル保存

アップロードは `data/uploads/{document_id}/original.{extension}` に保存し、元ファイル名を保存パスに使わない。同期ファイルはコピーせず、取り込み元から読む。
