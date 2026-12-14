export function artworkCandidates(src:string,appid?:number){
 if(!appid)return src?[src]:[];
 const automatic=!src||/^https:\/\/[^/]*steamstatic\.com\/store_item_assets\/steam\/apps\/\d+\/library_600x900\.jpg$/.test(src);
 const steam=['/api/steam-art?appid='+appid+'&v=4'];
 return [...new Set([...(automatic?[]:[src]),...steam].filter(Boolean))];
}
/** Wide banner for spotlights and game pages: Steam's library hero first, then the usual cover chain. */
export function heroCandidates(src:string,appid?:number){
 if(!appid)return src?[src]:[];
 return [...new Set(['/api/steam-art?appid='+appid+'&variant=hero&v=1',...artworkCandidates(src,appid)])];
}


