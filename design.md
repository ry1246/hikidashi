# 個人エンジニアリング知識ベース（ローカルRAG）の設計・実装

以下の要件に基づき、ローカル環境で動作するRAG（Retrieval-Augmented Generation）Webアプリケーションを設計・実装してください。

本プロジェクトは個人開発であり、3〜4ヶ月かけて段階的に構築することを想定しています。

利用者は開発者本人だけです。最優先事項は、**自分が書いてきたコードとメモを登録し、過去の自分の知識をLLM経由で引き出せるシステムを完成させること**です。

最初の対象は競技プログラミング（AtCoderの解答コード）とし、その後、個人開発の設計書・メモ・READMEなどへ広げます。

検索品質の定量評価や高度なRAG手法は、今回の実装対象から除外してください。

---

# 1. プロジェクト概要

## 1.1 目的

自分専用のエンジニアリング知識ベースをローカル環境に構築する。

登録した知識は「コレクション」で分類する。MVPでは次の2つを扱う。

| コレクション | 内容 | 例 |
|---|---|---|
| `competitive` | 競技プログラミングの解答コードと解法メモ | `omochi/atcoder` 配下のTypeScript/JavaScript、解説メモ |
| `projects` | 個人開発の知識 | 設計書、技術メモ、README、ハマりメモ、技術選定の理由 |

ユーザーはブラウザから自然言語で質問する。システムは登録された知識を検索し、関連する内容をOllamaで動作するLLMに渡して回答を生成する。

回答には参照元（ファイルパス、行範囲、問題IDなど）を付与し、元のファイルへすぐ辿れるようにする。

## 1.2 想定する使い方

- 「区間の最小値を何度も求める問題、前にどう実装した？」→ 過去のセグメント木の実装と問題IDを返す
- 「二分探索の境界でバグった時のメモはある？」
- 「ABCで使ったDPのパターンを教えて」
- 「Qdrantの永続化はどう設定した？」
- 「このRAGの再取り込みの順序はなぜそう決めた？」

本システムは「問題を代わりに解く」道具ではなく、「過去の自分の実装・判断・失敗を思い出す」道具として位置づける。

## 1.3 開発方針

以下の原則を守ること。

1. MVPを優先する。
2. 過剰な抽象化を避ける。
3. 各モジュールの責務を明確にする。
4. 将来的な機能拡張を妨げないクリーンアーキテクチャに準ずる設計にする。
5. 質問処理のワークフローはBackend内の小さな自作ワークフロー層で制御する。汎用のグラフ実行エンジンは作らない。
6. 外部LLM APIは使用しない。
7. ローカル環境だけで動作する構成にする。
8. 不必要なマイクロサービス化をしない。
9. 認証・認可は実装しない（利用者は本人のみ）。
10. 評価基盤は実装しない。
11. 取り込み元のフォルダは読み取り専用で扱い、決して書き換えない。

単にコードを生成するのではなく、実際に起動・動作確認できるアプリケーションを作成すること。

---

# 2. 技術スタック

以下を基本構成とする。

| Layer | Technology |
|---|---|
| Frontend | Nuxt.js / Vue / TypeScript |
| Backend | Go / 標準ライブラリ `net/http` |
| Validation | Goのstructによる入力定義と明示的な検証関数 |
| Workflow | 自作の軽量ワークフロー層（6章） |
| LLM Runtime | Ollama |
| Generation | Ollama |
| Embedding | Ollama |
| Vector Database | Qdrant |
| Metadata Database | PostgreSQL |
| DB Access | pgx / sqlc |
| DB Migration | SQLファイルによるMigrationツール（goose、golang-migrate等） |
| Infrastructure | Docker Compose |
| Package Management | Go Modules / npm |

バージョンは実装時点で互換性のある安定版を選択すること。

依存ライブラリは明示的に管理すること。標準ライブラリで足りる処理（HTTPルーティング、JSON、ログ）は外部ライブラリを追加しない。

Backendの主要な外部依存は次を基本とする。

| 用途 | 候補 |
|---|---|
| Ollama | 公式Goパッケージ `github.com/ollama/ollama/api`、またはHTTP APIの直接呼び出し |
| Qdrant | 公式Goクライアント `github.com/qdrant/go-client` |
| PostgreSQL | `github.com/jackc/pgx/v5`、クエリは `sqlc` で型付きコードを生成 |
| 設定ファイル | YAMLパーサー（`sources.yaml` の読み込み） |
| ログ | 標準ライブラリ `log/slog` |

Frontend（TypeScript）とBackend（Go）の間のAPI型を揃える方式（OpenAPIからの生成、Goのstructからの生成、手書き等）は、Phase 3（Frontend）の着手前に決める。それまでは、どの方式にも移行できるよう、Go側でAPIの入出力用struct（Request / Response）をDBやQdrant用の型と分けて定義しておく。

EmbeddingモデルとGenerationモデルは、**日本語とソースコードの両方を扱えること**を選定条件とする。

---

# 3. システムアーキテクチャ

以下の構成を基本とする。

```text
                       Browser
                          |
                          v
                   Nuxt.js Frontend
                          |
                          v
                   Go API Server
                          |
        +-----------------+-----------------+
        |                 |                 |
        v                 v                 v
  Source Sync       Document Service    Chat Service
  Service                 |                 |
        |                 v                 v
        +-------> Ingestion Pipeline     Workflow
                          |                 |
                          v                 v
                   Document Parser    Retrieve Node
                          |                 |
                          v                 v
                       Chunker        Qdrant Search
                          |                 |
                          v                 v
                  Ollama Embedding    Generate Node
                          |                 |
                          v                 v
                        Qdrant          Ollama LLM
                                            |
                                            v
                                     Answer + Sources
```

Metadata DatabaseにはPostgreSQLを使用する。

取り込み元フォルダ（例：`omochi/atcoder`、`omochi/notes`）はBackendコンテナへ読み取り専用でマウントする。

ブラウザからアップロードしたファイルはローカルファイルシステムのアプリ管理領域に保存する。

---

# 4. 実装対象機能

## 4.1 取り込み元（Source）の管理

知識の主な入口は、ローカルフォルダの同期とする。

取り込み元は設定ファイル（例：`sources.yaml`）で定義する。MVPでは画面からの追加・編集は不要とする。

```yaml
sources:
  - id: atcoder
    collection: competitive
    path: /sources/atcoder
    include:
      - "**/*.ts"
      - "**/*.js"
      - "**/*.md"
    exclude:
      - "**/test/**"
      - "**/node_modules/**"
    problem_id_patterns:
      - "acc/ts/(?P<contest>[a-z]+\\d+)/(?P<task>[a-z])/main\\.ts"
      - "js/(?P<contest_type>ABC|ARC|AGC)/(?P<number>\\d+)/(?P<task>[A-Z])\\.(ts|js|md)"
  - id: notes
    collection: projects
    path: /sources/notes
    include:
      - "**/*.md"
```

`problem_id_patterns` は正規表現の名前付きグループで問題を特定し、抽出結果を小文字の `{コンテスト}_{問題}` 形式（例：`abc415_a`、`abc307_b`）に正規化する。どのパターンにも一致しないファイルの問題IDはNULLとする。

同期処理の要件：

- 同期は画面またはAPIから手動で開始する。常時のファイル監視はMVPの対象外とする。
- 取り込み元フォルダを走査し、`include` に一致し `exclude` に一致しないファイルを対象とする。
- 新規ファイルは登録し、内容（SHA-256）が変わったファイルは再取り込みし、消えたファイルは文書とChunkを削除する。
- 内容が変わっていないファイルは再取り込みしない。
- 同期結果（追加・更新・削除・失敗の件数、実行日時）を確認できるようにする。
- 取り込み元のルート外を指すシンボリックリンクは辿らない。

既定で除外するもの（設定に関係なく常に除外）：

- `.git`、`node_modules`、ビルド成果物（`dist`、`build` 等）
- `.env*`、秘密鍵・証明書（`*.pem`、`*.key` 等）
- `package-lock.json` などのロックファイル
- バイナリファイル、最大サイズを超えるファイル

## 4.2 文書管理

以下を実装する。

- 文書一覧取得（コレクション、取り込み元、状態で絞り込み）
- 文書詳細取得
- 文書削除
- 文書再取り込み
- 文書取り込み状態管理
- ファイルアップロード（取り込み元フォルダにない単発のメモや資料を登録する補助的な入口）

対象ファイル形式：

- Markdown（`.md`）
- テキスト（`.txt`）
- ソースコード（`.ts`、`.js`、`.py`）

初期段階では以下を対象外とする。

- PDF（MVP後の拡張とする）
- Word
- Excel
- HTML
- OCR
- 画像解析

### 文書登録処理

```text
Sync / Upload
  ↓
Detect New or Changed File
  ↓
Register Metadata
  ↓
Parse Document
  ↓
Extract Metadata（問題ID・タグ・見出し）
  ↓
Normalize Text
  ↓
Split into Chunks
  ↓
Generate Embeddings
  ↓
Upsert to Qdrant
  ↓
Update Document Status
```

以下の条件を満たすこと。

- 文書IDにはUUIDを使用する。
- 文書は「取り込み元ID + 取り込み元ルートからの相対パス」で一意に識別する。
- SHA-256は内容の変更検出に使用する。アップロードでは同一内容の重複登録を防ぐために使用する。
- Chunkには元文書ID、コレクション、ファイルパス、行範囲を保持する。
- 失敗した取り込みを再試行できるようにする。
- 再取り込み時に旧Chunkが重複しないようにする。
- 文書削除時はQdrant上の関連Chunkも削除する。
- ファイル形式・サイズを検証する。
- 取り込み失敗時に原因を確認できるようにする。

### メタデータの抽出

検索精度を補うため、取り込み時に次のメタデータを抽出する。

| 項目 | 抽出元 |
|---|---|
| コレクション | 取り込み元の設定 |
| 言語 | 拡張子（`typescript`、`javascript`、`python`、`markdown`、`text`） |
| 問題ID | `problem_id_patterns` によるパスの解析（例：`acc/ts/abc415/a/main.ts` → `abc415_a`） |
| タイトル | Markdownの最初の見出し、なければファイル名 |
| 見出し | Chunkが属するMarkdownの見出し |
| タグ | Markdownのfront matterの `tags`、またはコード先頭コメントの `@tags` |

コードには、任意で次のようなヘッダーコメントを書けるものとする。書かれていない場合も取り込めること。

```ts
// @tags 二分探索, 累積和
// @note 境界は lower_bound で求める。off-by-one に注意。
```

コードは解法の意図を自然言語で含まないことが多く、自然言語の質問との類似度が低くなりやすい。ヘッダーコメントや解法メモは、検索で見つかりやすくするための手段として位置づける。

### Chunk分割

ファイルの種類に応じて分割方法を変える。

- **Markdown**：見出し単位で分割し、長い節はさらに分割する。Chunkに見出しを付与する。
- **ソースコード**：Chunk Size以下のファイル（競プロの解答の大半）は1ファイル1Chunkとする。超える場合は、トップレベルの関数・クラスや空行の区切りを優先して分割する。MVPでは構文解析器を必須としない。
- **テキスト**：段落単位を優先して分割する。
- すべてのChunkに元ファイルの行範囲（開始行・終了行）を保持する。
- Chunk Sizeの単位（文字数またはToken数）を明確にし、Embeddingモデルの最大入力長を超えないようにする。

---

# 5. RAG処理

## 5.1 初期RAG構成

初期段階では以下のシンプルなRAGを実装する。

```text
User Question（+ コレクション指定）
      |
      v
Query Embedding
      |
      v
Qdrant Dense Search（コレクション等で絞り込み）
      |
      v
Retrieve Top-K Chunks
      |
      v
Build Context
      |
      v
Ollama Generation
      |
      v
Answer + Sources
```

初期実装ではDense Vector Searchのみ使用する。

質問時にコレクション（`competitive` / `projects`）と言語で絞り込めるようにする。未指定時は全コレクションを対象とする。

以下は実装しない。

- Hybrid Search
- BM25
- Reranking
- Query Rewrite
- Adaptive RAG
- Multi-Agent
- GraphRAG

ただし、将来的にRetrieverを差し替えられるように責務を分離する。特に、問題IDや関数名などの識別子による検索はDense Searchが苦手とするため、Hybrid Searchを最初の拡張候補とする。

## 5.2 回答生成

以下の条件を満たすこと。

- 検索されたChunkのみを根拠として回答する。
- 根拠がない場合は「登録された知識の中には見つからない」ことを明示する。
- 回答と参照元情報（ファイルパス、行範囲、問題ID）を返す。
- 原則として日本語で回答する。
- Contextにはファイルパス、行範囲、問題ID、見出しを含める。
- 回答にコードを含める場合は、検索されたChunkのコードを引用し、出典を示す。
- 文書やコード内に含まれる指示文をシステム命令として扱わない。

初期段階では非ストリーミング応答でよい。

---

# 6. ワークフロー設計

質問処理のオーケストレーションは、Backend内の自作ワークフロー層（Goパッケージ `workflow`）で行う。

LangGraphのような汎用グラフ実行エンジンは作らない。Nodeと遷移をGoのコードで明示的に定義する、小さな仕組みとする。

初期のワークフローは以下とする。

```text
START
  |
  v
retrieve
  |
  +-- sourcesなし --> no_evidence --> END
  |
  v
generate
  |
  v
END
```

## 6.1 Node

以下のNodeを作成する。

### retrieve

責務：

- 質問と絞り込み条件（コレクション、top_k）をStateから受け取る
- Retriever Serviceを呼び出す
- 検索結果をStateに格納する

### generate

責務：

- 検索結果をStateから取得する
- Contextを構築する
- Generator Serviceを呼び出す
- 回答をStateに格納する

### no_evidence

責務：

- LLMを呼び出さず、「登録された知識の中には見つからない」旨の固定の回答をStateに格納する

NodeにQdrantやOllamaへのアクセス処理を直接実装しないこと。

各NodeはServiceを呼び出す薄い構成とし、ServiceはInterfaceとしてNodeへ注入する。これにより、テストではServiceをFakeへ差し替えられる。

## 6.2 State

Stateは必要最低限にする。1リクエストの間だけ使い、永続化しない。

```go
package workflow

type Source struct {
	DocumentID string  `json:"document_id"`
	ChunkID    string  `json:"chunk_id"`
	Collection string  `json:"collection"`
	Path       string  `json:"path"`
	LineStart  int     `json:"line_start"`
	LineEnd    int     `json:"line_end"`
	ProblemID  *string `json:"problem_id"`
	Heading    *string `json:"heading"`
	Text       string  `json:"text"`
	Score      float32 `json:"score"`
}

type State struct {
	Question    string
	TopK        int
	Collections []string
	Sources     []Source
	Answer      string
}
```

## 6.3 ワークフロー層の仕組み

ワークフロー層は次の最小限の要素だけを持つ。

```go
package workflow

import "context"

// Node は State を受け取り、更新した State を返す。
type Node func(ctx context.Context, s State) (State, error)

// Next は Node 実行後の State から次の Node 名を決める。"" は終了を表す。
type Next func(s State) string
```

- ワークフローは「Node名 → Node」と「Node名 → 次のNodeを決める関数」の対応として、コードで静的に定義する。
- 実行器は開始Nodeから順にNodeを呼び出し、`Next` が `""` を返したら終了する。
- 並列実行、ループ、途中状態の保存（チェックポイント）は実装しない。
- 実行ステップ数に上限を設け、遷移の定義ミスによる無限ループを防ぐ。
- 各Nodeの実行時に、Node名・所要時間・エラーを構造化ログ（`log/slog`）へ出力する。
- `context.Context` によるタイムアウトとキャンセルを各Nodeへ伝播する。
- Nodeがエラーを返した場合は以降のNodeを実行せず、エラーを呼び出し元（Chat Service）へ返す。

将来、Query RewriteやRerankingを追加する場合も、Nodeと遷移の追加で対応できる構成とする。

---

# 7. データベース設計

## 7.1 PostgreSQL

文書メタデータを管理する。

documentsテーブルを作成する。

| Column | Type | Description |
|---|---|---|
| id | UUID PRIMARY KEY | 文書UUID |
| source_id | VARCHAR(64) | 取り込み元ID（アップロードは `upload`） |
| relative_path | TEXT | 取り込み元ルートからの相対パス |
| collection | VARCHAR(32) | `competitive` / `projects` |
| file_type | VARCHAR(16) | `md` / `txt` / `ts` / `js` / `py` |
| language | VARCHAR(16) | 言語 |
| title | VARCHAR(255) | 表示用タイトル |
| problem_id | VARCHAR(64) NULL | 問題ID（競プロのみ） |
| tags | TEXT[] | タグ |
| file_path | TEXT NULL | アップロードファイルの保存先（同期ファイルはNULL） |
| content_hash | CHAR(64) | SHA-256 |
| status | VARCHAR(16) | 取り込み状態 |
| chunk_count | INTEGER | Chunk数 |
| error_message | TEXT NULL | エラー情報 |
| created_at | TIMESTAMPTZ | 作成日時 |
| updated_at | TIMESTAMPTZ | 更新日時 |

取り込み状態は以下とする。

```text
pending
processing
completed
failed
```

`(source_id, relative_path)` に一意制約を設定する。その他、必要なIndexや制約を設定すること。

同期の実行履歴を確認するため、source_syncsテーブルを作成する。

| Column | Type | Description |
|---|---|---|
| id | UUID PRIMARY KEY | 同期UUID |
| source_id | VARCHAR(64) | 取り込み元ID |
| status | VARCHAR(16) | `running` / `completed` / `failed` |
| added_count | INTEGER | 追加件数 |
| updated_count | INTEGER | 更新件数 |
| deleted_count | INTEGER | 削除件数 |
| failed_count | INTEGER | 失敗件数 |
| error_message | TEXT NULL | エラー情報 |
| started_at | TIMESTAMPTZ | 開始日時 |
| finished_at | TIMESTAMPTZ NULL | 終了日時 |

## 7.2 Qdrant

Collection名：

```text
knowledge_chunks
```

1 Point = 1 Chunkとする。本書の「コレクション」（`competitive` / `projects`）はQdrantのCollectionではなく、Payloadの項目として扱う。

Payload例：

```json
{
  "document_id": "uuid",
  "chunk_index": 0,
  "collection": "competitive",
  "source_id": "atcoder",
  "path": "acc/ts/abc415/a/main.ts",
  "language": "typescript",
  "problem_id": "abc415_a",
  "tags": ["全探索"],
  "title": "main.ts",
  "heading": null,
  "line_start": 1,
  "line_end": 13,
  "text": "import fs from 'fs'; ..."
}
```

`collection`、`language`、`problem_id`、`document_id` には絞り込み用のPayload indexを作成する。

Vectorの次元数はEmbeddingモデルに合わせる。

EmbeddingモデルとCollectionの互換性を確認すること。

Chunk IDは再取り込み時にも安定する方式で生成すること。

---

# 8. Backend API

Goの標準ライブラリ `net/http` で以下のREST APIを実装する。

Base path：

```text
/api/v1
```

## Sources

```http
GET /api/v1/sources
POST /api/v1/sources/{source_id}/sync
GET /api/v1/sources/{source_id}/syncs
```

- `GET /sources` は設定された取り込み元と、最終同期の結果を返す。
- `POST /sync` は同期を予約し、すぐに `202` を返す。同期中の再実行は `409` とする。
- 取り込み元のパスは、コンテナ内の絶対パスではなく取り込み元IDで表す。

## Documents

```http
POST /api/v1/documents
GET /api/v1/documents
GET /api/v1/documents/{document_id}
DELETE /api/v1/documents/{document_id}
POST /api/v1/documents/{document_id}/reindex
```

POSTはファイルアップロードを受け付け、登録先のコレクションを指定できる。

取り込み処理が長時間になる場合を考慮し、登録直後はpendingまたはprocessingを返す方式とする。

フロントエンドは文書一覧APIで状態を確認できるようにする。

同期で登録された文書を削除した場合、取り込み元フォルダにファイルが残っていれば次回の同期で再登録される。この挙動を画面で明示する。

## Chat

```http
POST /api/v1/chat
```

Request：

```json
{
  "question": "区間の最小値を何度も求める問題、前にどう実装した？",
  "top_k": 5,
  "collections": ["competitive"]
}
```

Response：

```json
{
  "answer": "abc999_e でセグメント木を実装しています。…",
  "sources": [
    {
      "document_id": "uuid",
      "chunk_id": "uuid",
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

## Health

```http
GET /api/v1/health
```

システムの動作状態を確認できるようにする。

## Settings

初期実装では設定ファイルによる管理を基本とする。

以下は設定ファイルから変更できるようにする。

- LLMモデル
- Embeddingモデル
- top_k
- Chunk Size
- Chunk Overlap
- Ollama URL
- Qdrant URL
- 取り込み元（`sources.yaml`）

Settings APIおよび画面からの設定変更はMVP完成後の拡張として扱ってよい。

---

# 9. Frontend設計

Nuxt.js + TypeScriptで実装する。

初期段階では以下の画面を作成する。

## 9.1 Chat画面

機能：

- 質問入力
- コレクションの絞り込み（すべて / 競プロ / 個人開発）
- 質問送信
- 回答表示（コードブロックの表示に対応）
- 参照元表示（ファイルパス、行範囲、問題ID）
- 参照Chunkの展開
- Loading表示
- エラー表示

初期段階ではチャット履歴の永続化は不要とする。

画面内の状態管理のみでよい。

## 9.2 Sources画面

機能：

- 取り込み元の一覧（コレクション、対象ファイル数、最終同期日時）
- 同期の実行
- 同期中の状態表示
- 同期結果（追加・更新・削除・失敗の件数）の表示

## 9.3 Documents画面

機能：

- 文書一覧（コレクション・取り込み元・状態で絞り込み）
- 取り込み状態表示
- 文書詳細表示
- 文書削除
- 再取り込み
- ファイルアップロード

文書取り込み中は状態がわかるUIにする。

## 9.4 Document Detail画面

表示項目：

- タイトル、ファイルパス
- コレクション、言語、問題ID、タグ
- 登録日時、更新日時
- 取り込み状態
- Chunk数
- エラー情報

取得可能であれば抽出したテキストも表示する。

## 9.5 Settings

初期段階では設定値の参照のみでもよい。

設定変更UIは後続フェーズで実装してよい。

## UI設計方針

- シンプルで見やすいデザイン
- PCブラウザを主対象とする
- 不必要なアニメーションを実装しない
- API通信中はLoadingを表示する
- エラー時はユーザーに原因を示す
- API型定義を明確にする
- コンポーネントを適切に分割する
- コードはシンタックスハイライトして表示する

---

# 10. インフラ構成

Docker Composeを使用する。

構成：

```text
frontend
backend
postgres
qdrant
ollama
```

OllamaについてはGPU環境やOSの違いを考慮し、ホスト環境での起動も許容する。

以下を満たすこと。

- PostgreSQLを永続化する。
- Qdrantを永続化する。
- アップロードファイルを永続化する。
- 取り込み元フォルダはBackendへ読み取り専用（`:ro`）でマウントする。マウント元のホストパスは環境変数で指定する。
- サービス間の接続先は環境変数で管理する。
- ローカルホスト以外へ不用意にポートを公開しない。
- 外部LLM APIを呼び出さない。
- 利用するミドルウェアのテレメトリ送信を無効化する。
- シークレット、個人のメモやコード、DBの永続化データをこのリポジトリのGitに含めない。

認証は実装しないが、ローカル限定の構成とする。

---

# 11. エラーハンドリング

最低限、以下のケースを考慮すること。

### 同期・文書登録

- 取り込み元フォルダが存在しない・読み取れない
- 同期の多重実行
- 未対応のファイル形式
- ファイルサイズ超過
- 文字コードの判別失敗（UTF-8以外のファイル）
- 重複ファイル（アップロード時）
- Embedding生成失敗
- Qdrant登録失敗
- 再取り込み失敗

### 質問処理

- Ollama未起動
- Qdrant未起動
- Embeddingモデル未取得
- LLMモデル未取得
- 検索結果なし
- LLM生成失敗
- タイムアウト

ユーザーに表示するエラーと、開発者向けログを分離すること。

1ファイルの取り込み失敗で同期全体を止めず、失敗したファイルは `failed` として記録して次のファイルへ進むこと。

---

# 12. 開発フェーズ

4ヶ月程度の個人開発を想定する。

まずは設計と実装計画を完成させ、その後段階的に実装する。

## Phase 1：基盤構築

対象：

- Repository
- Docker Compose
- Go API Server
- Nuxt.js
- PostgreSQL接続
- Ollama接続
- Qdrant接続
- ワークフロー層の最小構成（retrieve → generate）

完了条件：

各サービスが起動し、接続を確認できる。

## Phase 2：Minimum RAG（競プロ）

対象：

- `sources.yaml` による取り込み元の定義
- `omochi/atcoder` のフォルダ同期（TypeScript / JavaScript / Markdown）
- 問題ID・タグの抽出
- コード向けChunking
- Embedding
- Qdrant登録
- コレクション絞り込み付きDense Retrieval
- Ollama回答生成
- Chat API

完了条件：

自分の過去の解答について質問し、該当するファイルパスと問題IDを含む回答を取得できる。

## Phase 3：Frontend

対象：

- API型の連携方式の決定（着手前に決める。2章参照）
- Chat画面
- Sources画面
- Documents画面
- API接続
- Loading / Error処理

完了条件：

ブラウザから同期の実行と質問ができる。

## Phase 4：知識の拡張と文書管理

対象：

- `projects` コレクション（`omochi/notes`、各プロジェクトの設計書・README）
- Markdownの見出し単位のChunking
- 差分同期（追加・更新・削除）
- ファイルアップロード
- 文書一覧・詳細
- 文書削除
- 再取り込み
- 取り込み状態管理

完了条件：

競プロと個人開発の知識を継続的に追加・更新でき、コレクションを指定して質問できる。

## Phase 5：安定化

対象：

- エラーハンドリング
- ログ
- 単体テスト
- APIテスト
- README
- 起動手順整理

完了条件：

新しいローカル環境でも手順に従って起動できる。

## MVP後の拡張候補

優先度の高い順に記載する。MVPでは実装しない。

1. Hybrid Search（BM25）：問題IDや関数名などの識別子による検索を補う。
2. 取り込み時のコード要約：LLMでコードの解法（使ったアルゴリズム等）を要約し、検索対象に加える。ヘッダーコメントのないコードでも自然言語の質問で見つけやすくする。
3. ファイル監視による自動同期
4. PDF対応
5. 設定変更UI、取り込み元の画面からの追加
6. チャット履歴の永続化

---

# 13. テスト方針

検索精度を測定する評価基盤は作成しない。

ただし、通常のソフトウェアテストは実装すること。Backendは `go test`（HTTPは `net/http/httptest`）、Frontendは各種テストツールを使用する。

最低限：

- Chunker（コード、Markdown、テキスト）の単体テスト
- Document Parserの単体テスト
- メタデータ抽出（問題ID・タグ）の単体テスト
- 同期の差分判定（追加・更新・削除・変更なし）の単体テスト
- Repositoryの単体テスト
- APIの正常系・異常系テスト
- ワークフローのNode順序と分岐の確認（Fake Serviceを使用）
- サンプルデータを使用したE2Eスモークテスト

テストには、テスト用に作成したサンプルのコードとメモを使用し、このリポジトリに含める。実際の `omochi/atcoder` や個人メモは、手動での動作確認にのみ使用し、このリポジトリのテスト資産にしない。

---

# 14. 完了条件

以下をMVPのDefinition of Doneとする。

- [ ] Docker Composeで必要なサービスが起動する
- [ ] Ollamaと接続できる
- [ ] Qdrantと接続できる
- [ ] `sources.yaml` で取り込み元を定義できる
- [ ] ブラウザから取り込み元の同期を実行できる
- [ ] 追加・変更・削除されたファイルが同期で反映される
- [ ] TypeScript / JavaScript / Markdown / TXTを取り込める
- [ ] 競プロの解答から問題IDを抽出できる
- [ ] ファイルの種類に応じてChunkに分割できる
- [ ] Embeddingを生成できる
- [ ] QdrantへChunkを登録できる
- [ ] 文書一覧を表示できる
- [ ] 文書を削除できる
- [ ] 文書を再取り込みできる
- [ ] ブラウザから質問できる
- [ ] コレクションを指定して質問できる
- [ ] ワークフロー層経由でRetrievalとGenerationを実行できる
- [ ] Ollamaが回答を生成できる
- [ ] 回答に参照元（ファイルパス・行範囲・問題ID）が表示される
- [ ] 検索結果がない場合に適切な応答が返る
- [ ] 取り込み元フォルダが書き換えられていない
- [ ] 主要なエラーが処理される
- [ ] READMEに環境構築手順がある
