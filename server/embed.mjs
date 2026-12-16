// Include only summarized data. Escape HTML delimiters even in JSON script tags.
export function embedCache(html,cache,dev=false) {
  const payload=JSON.stringify({...cache,dev}).replaceAll('<','\\u003c')
  return html.replace('</head>',()=>'<script id="castle-cache" type="application/json">'+payload+'</script></head>')
}
