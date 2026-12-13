# アーキテクチャ

## 概要

Drijam は、React + TypeScript + Vite で構成された静的な楽器練習用Webアプリです。アプリのエントリーポイントは `src/main.tsx` で、画面は `src/App.tsx`、画面のスタイルは `src/App.css` にあります。サーバーサイド処理や外部APIへの通信はありません。

Vite の `base` は `./` です。ビルド成果物は相対パスでアセットを参照するため、GitHub Pages の本番・PRプレビューのサブパスで動作します。

## 画面構成

現在の画面はDAW風のダークテーマです。トランスポートバー、Keyに応じて移調・度数表示するBGMコードトラック、YourPlay録音トラック、Take一覧、右側AIチャットを配置します。BGMとYourPlayは左のチャンネルストリップにミキサーを持ち、メトロノームと各Takeにもミキサーを表示します。狭い画面ではチャットをメイン領域の下に並べます。

画面遷移はありません。`App` がBPMと再生状態を保持し、`Studio` が録音・入力設定・ミキサー・Take状態を保持します。`audio.ts` のWeb AudioスケジューラがBPMに沿ってコード伴奏、メトロノーム、カウントインを先行スケジュールし、`Studio` が再生位置を同期します。位置・和音周波数・ミキサーゲイン計算は `session.ts` の純粋関数で行います。

## データと状態

- `bpm`: `App` のReact state。初期値は `INITIAL_BPM`（120）で、40〜240の整数範囲で管理します。
- `isPlaying`: `App` のReact state。初期値は `false` です。
- キー、コード進行、拍子、小節数: 現在は `App.tsx` に固定表示値として記述されています。
- ループ、カウントイン、メトロノーム: `Studio` 内のUI状態です。音声スケジューラはループ終端、再生前の1小節カウントイン、および拍ごとのクリックに反映します。
- `position`: `Studio` 内の現在の小節・拍です。再生中にBPMに応じて進み、4小節の末尾から先頭に戻ります。停止時は先頭に戻ります。
- `key`: `Studio` の選択状態です。`getProgression` が固定されたコード進行パターンを選択Keyへ移調し、度数を計算します。
- 入力確認・録音セッション: `recording.ts` は選択した入力に2チャンネルを優先要求し、確認時はChannelSplitterNodeとAnalyserNodeでL/Rレベルを計測します。録音時はステレオ入力をそのまま、または選択したL/Rを分離してMediaRecorderに渡します。ブラウザーがモノラルと報告した場合、R録音を拒否します。設定を閉じるか変更すると確認用ストリームを停止します。録音Blobと波形サンプルはReact state/refsで一時保持され、ページ終了後は保存されません。
- 入力モニター: 録音入力のAnalyserNodeから別のGainNodeを通して出力し、初期値は無音です。利用者が明示的にONにするとYourPlayのミキサーゲインを反映します。録音と入力ストリームを共有し、録音データには出力ゲインを適用しません。入力用AudioContextでは `latencyHint: 'interactive'` を要求しますが、実レイテンシーはブラウザー、OS、入出力機器、バッファーに依存します。
- `takes`: `Studio` 内のTake名、Blob URL、録音形式、波形サンプル、時間、録音区間に切り取ったBGM発音イベントです。Blob URLはTake削除時と画面破棄時に解放し、Take全体をHTMLAudioElement経由で再生・録音形式のままダウンロードします。再生位置を基準にBGMイベントを先行スケジュールし、再生位置と個別ミキサーを保持します。
- `mix`: BGM、メトロノーム、YourPlay、各Takeの音量、Solo、Mute状態です。`audio.ts` はGainNodeとAnalyserNodeをトラックごとに生成し、ソロ／ミュートを実効ゲインへ反映します。メーターはトラック出力または録音入力の実測値です。

状態はメモリ上だけに保持され、リロード後の復元、永続化、共有は行いません。音声ファイルはブラウザー内でのみ処理します。

## コアロジック

`src/session.ts` はUIから独立した純粋関数と定数を提供します。

- `INITIAL_BPM`、`MIN_BPM`、`MAX_BPM`: BPMの初期値と上下限
- `changeBpm(bpm, amount)`: 増減後の値を上下限内に制限
- `togglePlaying(isPlaying)`: 再生状態を反転
- `advancePosition(position)`: 4/4の拍と4小節の位置を進め、末尾で先頭に戻す
- `getProgression(key)`: 固定コード進行を選択Keyへ移調しローマ数字度数を付与
- `isTrackAudible(trackId, tracks)`: Solo/Mute状態からチャンネル可聴状態を計算
- `beatDurationSeconds(bpm)`、`positionAtBeat(beatIndex)`、`rebaseTransportTimes(...)`: 拍間隔、4小節内の位置、BPM変更後の音声／表示の次拍時刻を計算
- `chordFrequencies(chord)`: 対応する7thコード名を4音の周波数へ変換
- `clipAccompaniment(events, start, end)`: 発音イベントを録音範囲に切り取り、Take先頭からの相対時間に変換
- `trackGain(trackId, tracks)`、`playbackPathGain(trackId, parentId, tracks)`: チャンネルおよびYourPlay/Take経路のミキサーゲインを計算
- `volumeToDb(volume)`、`amplitudeToDb(amplitude)`: フェーダー値と音声振幅をdB値に変換
- `takeName(number)`、`renameTake(takes, id, name)`: Take名の採番と空名を許可しないリネーム

このロジックは `src/session.test.ts` でテストされ、画面表示は `src/App.test.tsx` で確認されます。

## 拡張ポイント

- BPMに関する処理は `src/session.ts` に追加し、UIや音声タイミングから分離した純粋関数としてテストします。
- コード進行や拍子、小節数を編集可能にする場合は、現在 `App.tsx` に固定されている表示値とタイムライン生成を見直します。
- 和音ボイシングや音色を拡張する場合は周波数計算を `session.ts`、発音処理を `audio.ts` に追加し、純粋ロジックをテストします。
- 録音Takeを永続化する場合は保存先と容量上限を設計します。削除時は該当Blob URLを解放します。
- 入力デバイス変更を録音中に反映する場合は既存ストリームを安全に停止し、再取得するライフサイクルを追加します。
- 画面構成や状態・データモデルに変更があれば、この文書も実装に合わせて更新します。
