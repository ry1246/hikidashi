# 11. ワークフロー設計

Goのpackage `workflow` に、Nodeと遷移をコードで明示する小さな仕組みを作る。汎用のグラフ実行エンジンは作らない。

## 11.1 Graph

```mermaid
flowchart LR
    START((START)) --> R[retrieve]
    R --> C{sourcesあり?}
    C -->|Yes| G[generate]
    C -->|No| E[no_evidence]
    G --> END((END))
    E --> END
```

## 11.2 型

```go
type State struct {
	Question    string
	TopK        int
	Collections []string
	Languages   []string
	Sources     []Source
	Answer      string
}

// Node は State を受け取り、更新した State を返す。
type Node func(ctx context.Context, s State) (State, error)

// Next は次の Node 名を決める。"" は終了。
type Next func(s State) string
```

`Source` は `design.md` 6.2の定義に従う。Stateは1リクエスト内だけで使い、永続化しない。

## 11.3 Node責務

| Node | 入力 | 処理 | 出力 |
|---|---|---|---|
| `retrieve` | `Question`, `TopK`, `Collections`, `Languages` | Retriever呼び出し | `Sources` |
| `generate` | `Question`, `Sources` | Context構築とGenerator呼び出し | `Answer` |
| `no_evidence` | なし | LLMを呼ばず固定の回答を設定 | `Answer` |

ServiceはinterfaceとしてNodeへ注入し、テストではFakeに差し替える。

## 11.4 実行器

- 定義は「Node名 → Node」と「Node名 → Next」の静的な対応とする。
- 開始Nodeから順に実行し、`Next` が `""` で終了する。
- 並列実行、ループ、チェックポイントは実装しない。
- ステップ数に上限を設け、未定義のNode名はerrorにする。
- Node名・所要時間・エラーを `log/slog` に出力する。
- `context.Context` でタイムアウトとキャンセルを伝播する。
- Nodeがerrorを返したら後続を実行せず、Chat Serviceへ返す。
