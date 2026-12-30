# Deployment

The game runs at **https://cloudbreak.alandev.io.vn**: k3s cluster, namespace `indie-game-libraries`, kept in step by Argo CD.

```
push to main -> Actions: types, tests -> image, tried the way the cluster runs it -> ghcr.io/nguyenbinhanltv/cloudbreak:<commit>
             -> branch deploy -> Argo CD -> pod (nginx) -> Ingress -> Cloudflare
```

| File | What it is |
|---|---|
| `Dockerfile` | Builds the game and puts it into an nginx image without root rights. Textures, models, terrain and code are separate layers, so a release that changes only code is a small download for the cluster. |
| `deploy/site.mjs` | Runs in the image build. Compresses what shrinks, and writes the version of every file and the security policy for nginx. |
| `deploy/nginx.conf` | A file whose address names its content (`?v=<hash>`, or a hash in the name) may be kept for good. The page is asked for on every visit. |
| `deploy/check.mjs` | Compares a running copy with its build: `node deploy/check.mjs <address> dist 20` |
| `k8s/` | Deployment, service, ingress with a certificate from Let's Encrypt |
| `deploy/argocd-application.yaml` | Registered once with `kubectl --context alandev apply -f deploy/argocd-application.yaml` |
| `.github/workflows/release.yml` | The whole way from a push to the branch `deploy` |

`deploy` is written by the workflow only. A page that is open during a release keeps running; if it needs code that is gone, the game says so and offers to reload.

## Going back

```bash
git fetch origin deploy && git worktree add ../cloudbreak-deploy -B deploy origin/deploy && cd ../cloudbreak-deploy && git revert --no-edit HEAD && git push origin deploy
```

Argo CD puts the old image back within a few minutes. Repair `main` before the next push, or the bad version returns.

## Cloudflare

By default Cloudflare keeps `.webp`, `.bin`, `.js`, `.css` and `.woff2`, but not `.ktx2`, `.glb`, `.wasm` and `.json`: those come from the cluster for every new player. A cache rule for this host changes that: *eligible for cache*, edge time *use the origin's header, otherwise bypass*, browser time *respect origin*.
