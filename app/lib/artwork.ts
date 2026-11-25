export function artworkCandidates(src:string,appid?:number){
 if(!appid)return src?[src]:[];
 const automatic=!src||/^https:\/\/[^/]*steamstatic\.com\/store_item_assets\/steam\/apps\/\d+\/library_600x900\.jpg$/.test(src);
 const steam=['/api/steam-art?appid='+appid+'&v=4'];
 return [...new Set([...(automatic?[]:[src]),...steam].filter(Boolean))];
}


