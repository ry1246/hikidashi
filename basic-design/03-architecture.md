# 3. アーキテクチャ

## 3.1 システム構成

```mermaid
flowchart TB
    U[Browser]
    FE[Nuxt Frontend]
    API[Go API Server]
    SS[Source Sync Service]
    DS[Document Service]
    CS[Chat Service]
    IP[Ingestion Pipeline]
    WF[Workflow]
    RS[Retriever Service]
    GS[Generator Service]
    ES[Embedding Service]
    SRC[(Source Folders 読み取り専用)]
    FS[(Uploads)]
    DB[(PostgreSQL)]
    QD[(Qdrant)]
    OL[Ollama]

    U --> FE
    FE -->|HTTP/JSON・multipart| API
    API --> SS
    API --> DS
    API --> CS
    SS --> SRC
    SS --> IP
    SS --> DB
    DS --> IP
    DS --> DB
    DS --> FS
    IP --> ES
    IP --> QD
    IP --> DB
    ES --> OL
    CS --> WF
    WF --> RS
    WF --> GS
    RS --> ES
    RS --> QD
    GS --> OL
```

Ingestion Pipelineは、Document Parser → Metadata Extractor → Normalizer → Chunker → Embedding → Qdrant登録の順に処理する。

## 3.2 配置構成

```mermaid
flowchart LR
    subgraph LocalMachine[ローカルPC]
        B[Browser]
        O[Ollama<br/>ホスト起動を標準]
        S[(取り込み元フォルダ)]
        subgraph Compose[Docker Compose]
            F[frontend]
            A[backend]
            P[postgres]
            Q[qdrant]
            V1[(uploads volume)]
            V2[(postgres volume)]
            V3[(qdrant volume)]
        end
    end

    B -->|localhost| F
    F -->|/api/v1| A
    A --> P
    A --> Q
    A --> O
    A -->|ro mount| S
    A --> V1
    P --> V2
    Q --> V3
```

- 公開ポートはループバックアドレスへバインドする。
- 取り込み元フォルダは `:ro` でマウントし、ホスト側のパスは環境変数で指定する。
- サービス間の接続先は環境変数で切り替える。
- 永続データはPostgreSQL、Qdrant、ローカルファイルに置く。
- 不必要なマイクロサービス化をせず、Backend内を責務別packageに分割する。

## 3.3 Backendレイヤー

依存方向は外側から内側へ向ける。

```text
HTTP Handlers / Workflow Nodes
          ↓
Services
          ↓
Repository・Gateway の interface
          ↓
PostgreSQL・Qdrant・Ollama・File System の実装
```

interfaceは利用する側のpackageで定義する。Workflow Nodeは外部システムへ直接アクセスせず、Serviceを呼び出す。HTTP Handlerは入力検証、Service呼び出し、レスポンス変換に限定する。APIのRequest / Response structは、DBやQdrant用の型と分ける。
