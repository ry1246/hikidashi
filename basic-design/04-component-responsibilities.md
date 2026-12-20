# 4. コンポーネント責務

| コンポーネント | 主な責務 | 責務外 |
|---|---|---|
| Nuxt Frontend | 画面表示、入力検証、API呼び出し、ローディング・エラー表示、状態ポーリング | RAG処理、文書解析 |
| HTTP Handlers | HTTP入出力、入力検証、Service呼び出し、errorからHTTPへの変換 | DBや外部サービスへの直接アクセス |
| Source Sync Service | `sources.yaml` に基づく走査、除外、差分判定、同期結果の記録 | Chunk分割、Embedding、取り込み元への書き込み |
| Document Service | アップロード・取得・削除・再取り込み、重複判定、状態遷移 | 文書解析、Embedding生成の詳細 |
| Ingestion Pipeline | 取り込み処理の実行、失敗時の状態・エラー記録 | HTTPレスポンス生成 |
| Document Parser | ファイル形式別の読み込み、UTF-8検証、行番号の保持 | Chunk分割、保存 |
| Metadata Extractor | 問題ID、タグ、タイトル、言語の抽出 | 検索 |
| Text Normalizer | 改行コード・制御文字の正規化（行番号を変えない） | 内容の要約・翻訳 |
| Chunker | ファイル種別ごとの分割、行範囲と見出しの付与 | ベクトル生成 |
| Embedding Service | Ollama Embedding API呼び出し、次元の検証 | 検索条件の決定 |
| Document Repository | 文書メタデータと同期履歴のCRUD、状態遷移 | Chunkベクトル管理 |
| Chunk Repository | Qdrant Collection作成、upsert、検索、文書単位の削除 | Generation |
| Chat Service | ワークフローの起動、結果整形 | Node固有処理の直接実装 |
| Workflow | Nodeの実行順と分岐、実行ログ、ステップ数上限 | Qdrant・Ollamaへの直接アクセス |
| Retriever Service | Query Embedding、絞り込みとしきい値付きDense検索、Sourceへの変換 | 回答文生成 |
| Context Builder | 出典付きContextの構築、長さ制御、文書内指示の隔離 | 検索 |
| Generator Service | Prompt構築、Ollama Generation呼び出し | 文書永続化 |
| Config | 環境変数と `sources.yaml` の読み込み、起動時検証 | 画面からの設定変更、秘密情報の公開 |
| Health Service | PostgreSQL、Qdrant、Ollamaの状態確認 | 障害の自動復旧 |
