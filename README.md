# Card Market Price

Point your phone camera at Pokémon cards and see what they sell for. Finish the scan to get the list: picture, price,
estimated range by condition, and links to TCGplayer and Cardmarket.

This is a prototype. English and Portuguese cards are recognised; Japanese and Chinese ones are suggested to confirm.

## Run it

```bash
make setup
make dev      # http://localhost:5173
```

Browsers only allow the camera on `localhost` or `https`. To try it on a phone, serve `frontend/dist` (`make build`)
from any static https host that sends these headers, which let the models use several CPU threads:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

It also runs without them, only slower.

## Good to know

- **Condition prices are estimates.** Prices come from TCGplayer and Cardmarket through TCGdex, which has no
  per-condition data. The app applies fixed shares to the going rate (`domain/condition.ts`). Those shares are
  assumptions.
- **Copies can be undercounted.** Two copies of a card look the same, so they only count when seen side by side.
- **Camera images stay on the phone.** Only card ids are sent, to look up prices.
- **License.** `card-corners.onnx` is
  [duclvQ/tcg-card-detector](https://huggingface.co/duclvQ/tcg-card-detector), AGPL-3.0. Publishing the app means
  sharing its source under the same terms, buying an Ultralytics license, or replacing the model.
  `card-features.onnx` is a quantized [DINOv2-small](https://huggingface.co/facebook/dinov2-small), Apache-2.0.

How recognition works, and how it was measured: [docs/recognition.md](docs/recognition.md).
