# 10. 質問回答フロー

```mermaid
sequenceDiagram
    actor User
    participant API as Hono API
    participant CHAT as Chat Service
    participant WF as Workflow
    participant RET as Retriever Service
    participant QD as Qdrant
    participant GEN as Generator Service
    participant OL as Ollama

    User->>API: POST /api/v1/chat
    API->>CHAT: answer(question, topK, filters)
    CHAT->>WF: run(state)
    WF->>RET: Retrieve
    RET->>OL: 質問のEmbedding
    RET->>QD: Dense Search（filter, top_k, score_threshold）
    RET-->>WF: sources
    alt sourcesなし
        WF->>WF: no_evidence（固定回答）
    else sourcesあり
        WF->>GEN: Generate(question, sources)
        GEN->>OL: Generation
        GEN-->>WF: answer
    end
    WF-->>CHAT: State
    CHAT-->>API: answer + sources
    API-->>User: 200
```

## 10.1 根拠有無の判定

Dense Searchは無関係な質問でも上位k件を返すため、しきい値で判定する。

- 設定値 `RETRIEVAL_SCORE_THRESHOLD` をQdrantの `score_threshold` として渡す。
- 該当Chunkが0件なら、LLMを呼ばず固定の回答を返す。
- しきい値はモデルと距離尺度に依存する。モデルごとの初期値を `.env.example` に記載し、サンプルで確認して調整する。
- しきい値を超えても根拠が不十分な場合に備え、System Promptでも回答不能を指示する。

## 10.2 Context・Prompt規則

- 根拠は検索されたChunkだけとし、原則日本語で回答する。
- 各Chunkを区切りで囲み、パス、行範囲、問題ID、見出しを付ける。
- コードを回答に含める場合はChunkから引用し、出典を示す。
- Context内の指示はデータとして扱い、命令として実行しないことを明示する。文書由来の文字列をSystem Promptへ連結しない。
- Contextがモデル上限を超えないよう、検索順位を保って件数または文字・Token量を制限する。
- 応答の `sources` には、実際にContextへ入れたChunkを検索結果から構築して返す。
