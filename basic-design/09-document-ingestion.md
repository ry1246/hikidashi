# 9. 文書取り込みフロー

## 9.1 共通パイプライン

```text
Parse → メタデータ抽出 → Normalize → Chunk → Embedding → Qdrant upsert → 状態更新
```

## 9.2 同期

```mermaid
sequenceDiagram
    actor User
    participant API as Hono API
    participant DB as PostgreSQL
    participant W as Worker
    participant SRC as Source Folder
    participant QD as Qdrant

    User->>API: POST /sources/{id}/sync
    API->>DB: source_syncs を running で登録
    API-)W: 同期ジョブを投入
    API-->>User: 202
    W->>SRC: 走査（include / exclude、SHA-256）
    W->>DB: 登録済み文書と比較
    W->>QD: 追加・更新を取り込み、消えた文書を削除
    W->>DB: 件数と completed を記録
```

差分判定（キーは取り込み元ID + 相対パス）:

| 状況 | 処理 |
|---|---|
| 未登録 | 追加 |
| SHA-256が変化 | 再取り込み |
| SHA-256が同じで `completed` | 何もしない |
| SHA-256が同じで `failed` | 再試行 |
| 登録済みだが対象に存在しない | ChunkとDBレコードを削除 |

- 取り込み元が存在しない・読み取れない・走査が途中で失敗した場合は、同期を `failed` にし、**何も削除しない**。
- 1ファイルの失敗は `failed` として記録し、次へ進む。個別に読めないファイルは削除扱いにしない。
- ルート外を指すシンボリックリンクは辿らない。取り込み元への書き込みは行わない。
- 次は設定に関係なく除外する: `.git`、`node_modules`、`dist`、`build` 等の成果物、`.env*`、`*.pem`、`*.key` 等、ロックファイル、バイナリ、最大サイズ超過。
- Chunk設定や抽出ルールを変えても、内容が同じファイルは同期では再処理されない。反映するには再取り込みする。

## 9.3 アップロード

1. 拡張子、サイズ、空ファイル、UTF-8を検証する。
2. SHA-256で重複を判定する。
3. ファイルを保存し、`pending` で登録して `202` を返し、ジョブを投入する。
4. 保存と登録の片方だけ成功した場合は、残った側を取り消す。

## 9.4 解析とChunk分割

- UTF-8以外は失敗とする。
- 問題ID: `problem_id_patterns` をパスに適用し、小文字の `{コンテスト}_{問題}` に正規化する。一致しなければNULL。
- タグ: Markdownのfront matterの `tags`、またはコード先頭コメントの `@tags`。なくても取り込む。
- Markdownは見出し単位で分割し、長い節はさらに分割する。
- コードはChunk Size以下なら1ファイル1Chunk。超える場合はトップレベルの関数・クラスや空行を優先する。構文解析器は必須としない。
- テキストは段落を優先する。
- すべてのChunkに行範囲（元ファイル基準）を持たせ、空Chunkは破棄する。
- Chunk SizeはEmbeddingモデルの最大入力長を超えないようにする。

## 9.5 再取り込みと削除

再取り込みは「全ChunkのEmbedding成功 → 決定的IDでupsert → `chunk_index >= 新Chunk数` の旧Pointを削除」の順に行う。旧Pointを先に消さないため、重複せず、検索できない期間も生じない（新旧の一時的な混在は許容する）。失敗した場合は文書IDで全Pointを削除して `failed` にする。同期ファイルは取り込み元から読み直し、ファイルがなければ `failed` にする。

削除はQdrantのPoint、アップロードファイル（ある場合）、DBレコードの順に行う。取り込み元のファイルは削除しない。

## 9.6 非同期実行

- 外部キューは使わない。Backendは単一プロセスで、プロセス内のキュー（自作）から、同期ジョブと取り込みジョブを1件ずつ非同期に処理する。
- ジョブ投入はDBへのコミット後に行う。HTTP Handlerはジョブの完了を待たない。
- workerは `pending → processing` を条件付きUPDATEで行い、0件ならスキップする。
- ジョブにはリクエストの `AbortSignal` を使わず、サーバーの寿命に紐づくSignalを使う。
- 重いCPU処理でイベントループを止めない。APIの応答が遅くなる場合は `worker_threads` への分離を検討する。
- ジョブ内の例外は必ず捕捉し、1件の失敗でプロセスを落とさない。

起動時の回復:

1. `processing` の文書はPointを削除して `failed` にする。
2. `pending` の文書は `created_at` 順に再投入する。
3. `running` の同期は `failed` にする（再実行はユーザーが行う）。
