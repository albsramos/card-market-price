# Card Market Price

Point your phone camera at Pokémon cards and see what they sell for. Finish the scan to get the list: picture, price,
estimated range by condition, and links to TCGplayer and Cardmarket.

This is a prototype. English and Portuguese cards are recognised; Japanese and Chinese ones are suggested to confirm.

## Run it

```bash
make setup
make dev      # http://localhost:5173
```

Browsers only allow the camera on `localhost` or `https`. To try it on a phone, use GitHub Pages: set **Settings > Pages >
Source** to **GitHub Actions** once, and `.github/workflows/pages.yml` puts every push online. Pages on a private
repository needs a paid GitHub plan, and the site itself is public either way.

Any other static https host works too. The service worker adds the headers that let the models use several CPU threads.

## Good to know

- **Condition prices are estimates.** Prices come from TCGplayer and Cardmarket through TCGdex, which has no
  per-condition data. The app applies fixed shares to the going rate (`domain/condition.ts`). Those shares are
  assumptions.
- **Copies can be undercounted.** Two copies of a card look the same, so they only count when seen side by side.
- **Camera images stay on the phone.** Only card ids are sent, to look up prices.
- **License.** `card-corners.onnx` is
  [duclvQ/tcg-card-detector](https://huggingface.co/duclvQ/tcg-card-detector), AGPL-3.0. Publishing the app means
  sharing its source under the same terms, buying an Ultralytics license, or replacing the model.
  `card-number.onnx` was trained for this app by `tools/train_number_reader.py`.
  `card-features.onnx` is a quantized [DINOv2-small](https://huggingface.co/facebook/dinov2-small), Apache-2.0.

How recognition works, and how it was measured: [docs/recognition.md](docs/recognition.md).
