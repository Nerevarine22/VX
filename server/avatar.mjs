// Only use the public avatar of the approved author. There is never a second
// provider API call or a credential on the independent image download.
const maxSize=256*1024

function imageType(file) {
  if(file.subarray(0,3).equals(Buffer.from([255,216,255]))) return 'jpeg'
  if(file.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'png'
  if(file.toString('ascii',0,4)==='RIFF' && file.toString('ascii',8,12)==='WEBP') return 'webp'
}

export async function cacheAvatar(db,handle,tweets,download) {
  const author=tweets.find(t=>t?.author?.userName?.toLowerCase()===handle.toLowerCase() && t.author.profilePicture)?.author
  if (!author) return
  const url=new URL(author.profilePicture)
  if (url.origin!=='https://pbs.twimg.com' || url.username || url.password ||
      !/^\/profile_images\/\d+\/[\w.-]+\.(jpg|jpeg|png|webp)$/i.test(url.pathname)) return
  url.search=''
  url.hash=''
  url.pathname=url.pathname.replace(/_normal(?=\.)/,'_bigger')
  const last=db.prepare('SELECT url FROM avatar_cache WHERE handle=?').get(handle)
  if (last?.url===url.href) return
  const response=await download(url,{redirect:'error',signal:AbortSignal.timeout(4500)})
  if (!response.ok || !response.body || Number(response.headers.get('content-length'))>maxSize) return
  let size=0
  const chunks=[]
  for await (const chunk of response.body) {
    size+=chunk.length
    if (size>maxSize) return
    chunks.push(chunk)
  }
  const image=Buffer.concat(chunks)
  const type=imageType(image)
  if (!type) return
  const data='data:image/'+type+';base64,'+image.toString('base64')
  db.prepare('INSERT OR REPLACE INTO avatar_cache(handle,url,image) VALUES(?,?,?)').run(handle,url.href,data)
}
