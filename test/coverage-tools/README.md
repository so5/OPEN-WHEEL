# E2E テストのコードカバレッジ

E2E テストが、クライアントとサーバのどのコードを実行したかを計測します。通常のビルドとテストには影響しません(計測するときだけ有効になります)。

## 計測の方法
- **クライアント**: `WHEEL_COVERAGE=1` でビルドすると、`vite-plugin-istanbul` がクライアントのコード(`client/src`)を計装します(`client/vite.config.ts`、Dockerfile の `WHEEL_COVERAGE` 引数)。テストが、画面の `window.__coverage__` を集めて `coverage-output/client/` に保存します。
- **サーバ**: WHEEL のコンテナを `NODE_V8_COVERAGE` 付きで起動し、V8 のカバレッジを取ります(`server/app` の下のみを集計)。`flushOnSignal.cjs` を `NODE_OPTIONS` で読み込み、テストの後に WHEEL に SIGUSR2 を送って書き出させます(Node は正常に終了したときにしか書き出さず、コンテナを止めると WHEEL は強制終了されるため)。
- **まとめ**: `report.js` が両方を istanbul の形式にまとめ、`coverage-output/report/` に出力します。コンテナの中のパス(`/usr/src/...`)は、このリポジトリのパスに置き換えます。

計測用の設定は `compose.coverage.yml` にあり、`compose.yml` に重ねて使います。

## 実行
```bash
cd test
npm run test:e2e:coverage                                    # 全テスト
npm run test:e2e:coverage -- --spec cypress/e2e/home.cy.js   # 一部のテスト
```
- `test:e2e` と同じく、実際の WHEEL のコンテナとテスト用のリモートホストを起動し、Cypress を実行し、最後にコンテナを止めます。
- 結果は `coverage-output/report/index.html`(ファイルごとの表示)、`coverage-final.json`(全データ)、`coverage-summary.json`(ファイルごとの割合)です。
- 集計だけをやり直す: `node coverage-tools/report.js coverage-output`

## 注意
- 計測用のイメージ(`wheel_e2e_test_coverage`)は、通常のイメージ(`wheel_e2e_test`)とは別に作られます。
- 一度も読み込まれなかったファイルは、レポートに出てきません(0% として表示されるのではなく、一覧に載りません)。
- 実行回数は、同じ画面を複数のテストで使う場合に重複して数えられることがあります。実行されたかどうか(0 か 1 以上か)で判断してください。
