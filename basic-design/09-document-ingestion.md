# 9. 文書取り込みフロー

## 9.1 登録シーケンス

```mermaid
sequenceDiagram
    actor User
    participant FE as Nuxt Frontend
    participant API as FastAPI
    participant DOC as Document Service
    participant FS as File System
    participant DB as PostgreSQL
    participant ING as Ingestion Service
    participant OL as Ollama Embedding
    participant QD as Qdrant

    User->>FE: ファイルを選択して登録
    FE->>API: POST /api/v1/documents
    API->>DOC: upload(file)
    DOC->>DOC: 形式・サイズ検証、SHA-256計算
    DOC->>DB: content_hash重複確認
    alt 重複あり
        DOC-->>API: DuplicateDocument
        API-->>FE: 409 Conflict
    else 新規文書
        DOC->>FS: UUID配下へ安全に保存
        DOC->>DB: status=pendingで登録
        DOC-->>API: Document
        API-->>FE: 202 Accepted
        DOC-)ING: 取り込みを非同期開始
        ING->>DB: status=processing
        ING->>ING: Parse → Normalize → Chunk
        loop Chunk batch
            ING->>OL: Embedding生成
            OL-->>ING: vectors
            ING->>QD: Points upsert
        end
        ING->>DB: status=completed, chunk_count=N
        FE->>API: GET /documents（ポーリング）
        API-->>FE: completed
    end
```

## 9.2 処理規則

1. API受付中に形式、拡張子、MIME、サイズ、空ファイルを検証する。
2. ストリームとしてSHA-256を計算し、一時保存後に重複を判定する。
3. ファイル保存とメタデータ登録が片方だけ成功した場合は補償処理し、孤児ファイルを残さない。
4. 文書登録後は速やかに `202` を返し、取り込み本体を非同期で実行する。
5. Parser出力はページまたはセクション単位のメタデータを保持する。
6. 正規化では検索に不要な空白を整えるが、意味を変える加工は行わない。
7. Chunk SizeとOverlapは設定値とし、空Chunkは破棄する。
8. Embeddingは過負荷を避けるバッチ単位で生成する。
9. すべてのPoint登録後に文書を `completed` にする。
10. 途中失敗時は作成済みPointを文書IDで削除し、文書を `failed` にして原因を記録する。

## 9.3 再取り込み

```mermaid
sequenceDiagram
    participant API as FastAPI
    participant DOC as Document Service
    participant DB as PostgreSQL
    participant ING as Ingestion Service
    participant QD as Qdrant

    API->>DOC: reindex(document_id)
    DOC->>DB: 文書・元ファイル存在確認
    DOC->>DB: status=pending, error=NULL
    DOC-->>API: 202 Accepted
    DOC-)ING: 非同期実行
    ING->>DB: status=processing
    ING->>ING: Parse → Normalize → Chunk → Embed（全Chunk分）
    ING->>QD: 決定的IDで新Pointをupsert（chunk_index 0..N-1を上書き）
    ING->>QD: document_id一致かつchunk_index >= Nの旧Pointを削除
    ING->>DB: completed, chunk_count=N
```

置換は「全Chunkの生成とEmbeddingの成功 → 新Pointのupsert → 余った旧Pointの削除」の順に行う。

- 旧Pointを先に全件削除しないため、再取り込み中も文書は検索対象に残り、検索できない期間が生じない。
- Point IDは `document_id` と `chunk_index` から決定的に生成するため、upsertで同じ位置の旧Pointが上書きされ、重複しない。新しいChunk数Nが旧Chunk数より少ない場合に残る `chunk_index >= N` のPointだけを削除する。この削除のため、`chunk_index` にもPayload indexを作成する。
- upsert中は新旧Chunkが一時的に混在しうる。MVPでは単一利用者を前提にこれを許容し、一時Collectionによる完全なアトミック置換は行わない。
- Parse・Embedding・upsert・削除のいずれかが失敗した場合は、初回取り込みと同様に文書IDで全Pointを削除し、`failed` として原因を記録する。これにより「`failed` の文書のPointはQdrantに残らない」状態を保つ。元ファイルは保持するため再試行できる。

## 9.4 削除

削除はQdrantの関連Point、元ファイル、PostgreSQLメタデータの順に実行する。途中失敗時に「削除済み」と誤表示しないよう、PostgreSQLレコードは最後まで保持する。

`pending` と `processing` の文書の削除は `409 DOCUMENT_BUSY` とする（8.1の操作表）。`pending` を削除可能にすると、キュー投入済みのジョブが元ファイルのない状態で開始されるためである。ジョブのキャンセル機構は導入後に検討する。

## 9.5 非同期実行方式

MVPでは外部キューやワーカープロセスを使わず、Backendプロセス内で取り込みを実行する。

- Backendは単一プロセス（Uvicorn worker数1）で起動する。複数プロセスでの実行は対象外（1.3）。
- 起動時に取り込み用のバックグラウンドワーカーを1つ生成し、プロセス内キューから文書IDを1件ずつ取り出して処理する。同時実行数は1とし、Ollamaへの過負荷を防ぐ。
- ジョブ投入は、`pending` 状態がPostgreSQLにコミットされた後に行う。キューには文書IDだけを入れ、処理対象の状態はPostgreSQLを正とする。
- ワーカーは処理開始時に `pending → processing` を条件付きUPDATEで遷移させ、更新件数が0件なら処理をスキップする。
- CPU負荷の高い解析やOllama・Qdrantの同期呼び出しは、APIの応答を妨げないようイベントループ外（スレッド）で実行する。

プロセス内キューは再起動で失われるため、起動時に次の回復処理を行う。

1. `processing` の文書：中断されたものとして、文書IDで部分登録されたPointを削除し、`failed`（エラー要約「取り込みが中断されました。再取り込みしてください。」）にする。
2. `pending` の文書：まだ処理が始まっていないため、`created_at` の昇順でキューへ再投入する。

具体的な実装手段（`asyncio` タスク、スレッド等）は実装時に選定するが、上記の振る舞いを満たすこと。
