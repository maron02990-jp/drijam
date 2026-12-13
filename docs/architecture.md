# アーキテクチャ

## 概要

Drijam は、React + TypeScript + Vite で構成された静的な楽器練習用Webアプリです。アプリのエントリーポイントは `src/main.tsx` で、画面は `src/App.tsx`、画面のスタイルは `src/App.css` にあります。サーバーサイド処理や外部APIへの通信はありません。

Vite の `base` は `./` です。ビルド成果物は相対パスでアセットを参照するため、GitHub Pages の本番・PRプレビューのサブパスで動作します。

## 画面構成

現在の画面はDAW風のダークテーマです。トランスポートバー、Keyに応じて移調・度数表示するBGMコードトラック、YourPlay録音トラック、Take一覧、右側AIチャットを配置します。BGMとYourPlayは左のチャンネルストリップにミキサーを持つ共通レイアウトです。狭い画面ではチャットをメイン領域の下に並べます。BGM自体は音源未接続で再生カーソルのみを表示します。

画面遷移はありません。`App` がBPMと再生状態を保持し、`Studio` が録音・入力設定・ミキサー・Take状態を保持します。再生中はBPM間隔で位置を更新し、ループ設定に従います。位置とコード計算は `session.ts` の純粋関数で行います。

## データと状態

- `bpm`: `App` のReact state。初期値は `INITIAL_BPM`（120）で、40〜240の整数範囲で管理します。
- `isPlaying`: `App` のReact state。初期値は `false` です。
- キー、コード進行、拍子、小節数: 現在は `App.tsx` に固定表示値として記述されています。
- ループ、カウントイン、メトロノーム: `Studio` 内のUI状態でON/OFFを表示します。音声処理には接続されていません。
- `position`: `Studio` 内の現在の小節・拍です。再生中にBPMに応じて進み、4小節の末尾から先頭に戻ります。停止時は先頭に戻ります。
- `key`: `Studio` の選択状態です。`getProgression` が固定されたコード進行パターンを選択Keyへ移調し、度数を計算します。
- 録音セッション: `recording.ts` がマイクストリーム、AnalyserNode、MediaRecorderの生成と破棄を担当します。入力Gainはアプリで処理せず、録音Blobと波形サンプルはReact state/refsで一時保持され、ページ終了後は保存されません。
- `takes`: `Studio` 内のTake名、Blob URL、波形サンプル、時間です。Blob URLは画面破棄時に解放し、Take全体をHTMLAudioElement経由で再生します。
- `mix`: BGM/YourPlayの音量、Solo、Mute状態です。左側チャンネルストリップに表示されます。YourPlayのTake再生にはGainNodeで反映されます。録音入力Gainはオーディオインターフェース側で扱います。BGM音源がないためBGMのdBは再生状態・フェーダーによる推定表示です。

状態はメモリ上だけに保持され、リロード後の復元、永続化、共有は行いません。`isPlaying` はUI上の状態であり、音声やメトロノームを再生する機能はありません。

## コアロジック

`src/session.ts` はUIから独立した純粋関数と定数を提供します。

- `INITIAL_BPM`、`MIN_BPM`、`MAX_BPM`: BPMの初期値と上下限
- `changeBpm(bpm, amount)`: 増減後の値を上下限内に制限
- `togglePlaying(isPlaying)`: 再生状態を反転
- `advancePosition(position)`: 4/4の拍と4小節の位置を進め、末尾で先頭に戻す
- `getProgression(key)`: 固定コード進行を選択Keyへ移調しローマ数字度数を付与
- `isTrackAudible(trackId, tracks)`: Solo/Mute状態からチャンネル可聴状態を計算
- `volumeToDb(volume)`、`amplitudeToDb(amplitude)`: フェーダー値と音声振幅をdB値に変換
- `takeName(number)`、`renameTake(takes, id, name)`: Take名の採番と空名を許可しないリネーム

このロジックは `src/session.test.ts` でテストされ、画面表示は `src/App.test.tsx` で確認されます。

## 拡張ポイント

- BPMに関する処理は `src/session.ts` に追加し、UIや音声タイミングから分離した純粋関数としてテストします。
- コード進行や拍子、小節数を編集可能にする場合は、現在 `App.tsx` に固定されている表示値とタイムライン生成を見直します。
- BGM音源を追加する場合は専用の音源・Gain・Analyser経路を追加し、現在の推定メーターを実測値に置き換えます。
- 録音Takeの保存や削除を追加する場合はBlob URLの解放・保存先・容量上限を設計します。カウントイン、メトロノームは音声エンジンに接続していません。
- 入力デバイス変更を録音中に反映する場合は既存ストリームを安全に停止し、再取得するライフサイクルを追加します。
- 画面構成や状態・データモデルに変更があれば、この文書も実装に合わせて更新します。
