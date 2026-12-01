/** UI-only scroll viewport bounds. Does not read or alter the world/camera. */
export function fitViewFan({anchor,width,height,fullHeight,expanded}){
 const cardWidth=Math.max(44,Math.min(anchor.width,width-32)),outerWidth=cardWidth+16;
 const left=Math.max(8,Math.min(anchor.left-8,width-8-outerWidth));
 let top=Math.max(8,anchor.top-4),available=Math.max(0,height-8-top),overlay=false;
 if(expanded&&available<60){top=8;available=Math.max(0,height-16);overlay=true;}
 const needed=fullHeight+12;
 return{left,top,cardWidth,outerWidth,maxHeight:available,scrollable:Boolean(expanded&&needed>available),overlay};
}
export function revealViewCard({viewportTop,viewportBottom,cardTop,cardBottom,scrollTop}){
 if(cardTop<viewportTop+4)return Math.max(0,scrollTop+cardTop-viewportTop-4);
 if(cardBottom>viewportBottom-8)return Math.max(0,scrollTop+cardBottom-viewportBottom+8);
 return scrollTop;
}
