# Thumbnail Worker

This Cloudflare Worker serves still WebP thumbnails of uploaded media at
`https://thumbs.boluochat.com/<size>/<media-id>`, where the size is `small` or
`large`.

Thumbnails are generated on first request with the Images binding and stored in
the `boluo-media-thumbnails` bucket, whose lifecycle rule deletes them after 180 days.
When a thumbnail cannot be served, for example because the monthly transformation
quota is used up, the Worker redirects to the original.

Clients only use the Worker when the server sets `PUBLIC_THUMBNAIL_URL`.

```sh
npm run dev --workspace=@boluo/thumbs
npm run test --workspace=@boluo/thumbs
```

The `boluo-thumbs` Worker service is deployed by the production release job. Its
custom domain and bucket are managed by Pulumi under `infra/cloudflare`. The
`deploy` script stops Wrangler from creating a missing bucket, which would
conflict with Pulumi and ignore the configured location.
