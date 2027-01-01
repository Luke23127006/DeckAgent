import { DeckError } from '@deckagent/deck'
import { inspectControlledLayout } from '@deckagent/html-format'
import { decodeEditableRegions, decodeLayoutWarnings } from '@deckagent/presentation-document'
import type { EditableRegion, LayoutWarning } from '@deckagent/presentation-document'

export type RenderCheckMode = 'strict' | 'user-edit'

export interface RenderCheckResult {
  readonly regions: readonly EditableRegion[]
  readonly warnings: readonly LayoutWarning[]
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

const allowedCodes = [
  'ARTIFACT_IMAGE_UNREADABLE',
  'ARTIFACT_EMPTY',
  'ARTIFACT_REQUIRED_CONTENT_MISSING',
  'ARTIFACT_UNREADABLE',
  'ARTIFACT_OVERFLOW',
  'ARTIFACT_LAYOUT_GEOMETRY',
]

/** The in-page check of the exact materialized document; every measurement stays inside the 1280x720 viewport. */
export function buildValidationExpression(requiredText: readonly string[], mode: RenderCheckMode = 'strict'): string {
  const userEdit = mode === 'user-edit'
  return `(async()=>{
        await document.fonts.ready;
        const userEdit=${JSON.stringify(userEdit)};
        const warnings=[];
        const seenWarnings=new Set();
        const failure=(code,element,limit='Visible bounds inside 1280x720')=>{
          const binding=element?.closest('[data-node-id]')?.getAttribute('data-node-id');
          const rect=element?.getBoundingClientRect();
          return {code,path:binding?'document.'+binding:'nativeSource.'+(element?.tagName.toLowerCase()??'body'),expected:rect?limit+'; measured '+[rect.left,rect.top,rect.right,rect.bottom].map(n=>Math.round(n)).join(','):'All required text and images visible inside 1280x720'};
        };
        const recordWarning=(issue)=>{
          if(warnings.length>=100) return;
          const key=issue.code+':'+issue.path;
          if(seenWarnings.has(key)) return;
          seenWarnings.add(key);
          warnings.push({
            code:issue.code,
            path:String(issue.path).slice(0,130),
            message:'The rendered slide exceeds visibility or layout bounds.',
            ...(typeof issue.expected==='string'&&issue.expected.length?{expected:issue.expected.slice(0,500)}:{}),
          });
        };
        const round2=n=>Math.round(n*100)/100;
        const ceil2=n=>Math.ceil(n*100)/100;
        const extractRegions=()=>{
          const regions=[];
          const readStyle=(el)=>{
            const cs=getComputedStyle(el);
            const style={};
            if(cs.fontFamily&&cs.fontFamily.trim()) style.fontFamily=cs.fontFamily.trim().slice(0,200);
            const fs=parseFloat(cs.fontSize);
            if(Number.isFinite(fs)&&fs>0) style.fontSizePx=round2(fs);
            if(cs.fontWeight&&cs.fontWeight.trim()) style.fontWeight=cs.fontWeight.trim().slice(0,40);
            const lh=parseFloat(cs.lineHeight);
            if(Number.isFinite(lh)&&lh>0) style.lineHeightPx=round2(lh);
            const align=cs.textAlign==='start'?'left':cs.textAlign==='end'?'right':cs.textAlign;
            if(align==='left'||align==='center'||align==='right') style.textAlign=align;
            if(cs.color&&cs.color.trim()) style.color=cs.color.trim().slice(0,64);
            if(cs.backgroundColor&&cs.backgroundColor.trim()) style.backgroundColor=cs.backgroundColor.trim().slice(0,64);
            return Object.keys(style).length?style:undefined;
          };
          const pushRegion=(el,nodeId,subPath)=>{
            if(regions.length>=200) return;
            const rect=el.getBoundingClientRect();
            if(!(rect.width>0&&rect.height>0)) return;
            const style=readStyle(el);
            const entry={
              nodeId,
              ...(subPath?{subPath}:{}),
              bounds:{x:round2(rect.left),y:round2(rect.top),width:ceil2(rect.width),height:ceil2(rect.height)},
              ...(style?{style}:{}),
            };
            regions.push(entry);
          };
          for(const el of document.querySelectorAll('[data-node-id]')){
            const nodeId=el.getAttribute('data-node-id');
            if(!nodeId||!/^[\\w-]{1,64}$/.test(nodeId)) continue;
            pushRegion(el,nodeId);
            const listItems=el.querySelectorAll(':scope > li');
            listItems.forEach((li,index)=>pushRegion(li,nodeId,'items.'+index));
            const caption=el.querySelector('figcaption');
            if(caption) pushRegion(caption,nodeId,'caption');
          }
          return regions;
        };
        const images = await Promise.all(Array.from(document.images, i=>i.decode().then(()=>i.naturalWidth>0,()=>false)));
        if(images.some(ok=>!ok)) return failure('ARTIFACT_IMAGE_UNREADABLE',document.images[images.indexOf(false)]);
        const normalize=s=>s.replace(/\\s+/g,' ').trim();
        const text=normalize(document.body.innerText);
        if(!text && !images.length) return failure('ARTIFACT_EMPTY');
        const required=${JSON.stringify(requiredText)};
        if(required.some(t=>!text.includes(normalize(t)))) return failure('ARTIFACT_REQUIRED_CONTENT_MISSING');
        // The logo is the background of a pseudo-element, so its picture has no box of its own.
        const logo=await (async()=>{
          const s=getComputedStyle(document.body,'::after');
          const source=/^url\\("(data:[^"]+)"\\)$/.exec(s.backgroundImage)?.[1];
          if(!source) return null;
          const [left,top,width,height]=[s.left,s.top,s.width,s.height].map(parseFloat);
          const picture=new Image();picture.src=source;
          const isRead=await picture.decode().then(()=>picture.naturalHeight>0,()=>false);
          const drawn=isRead?Math.min(width,height*picture.naturalWidth/picture.naturalHeight):width;
          const x=s.backgroundPositionX==='100%'?left+width-drawn:left;
          return {left:x,top,right:x+drawn,bottom:top+height};
        })();
        const isOnLogo=rects=>!!logo && [...rects].some(r=>r.right>logo.left+1 && r.left<logo.right-1 && r.bottom>logo.top+1 && r.top<logo.bottom-1);
        const overflow=(element,rect,rects)=>{
          if(isOnLogo(rects)) return failure('ARTIFACT_OVERFLOW',element,'No content on the logo at '+[logo.left,logo.top,logo.right,logo.bottom].map(n=>Math.round(n)).join(','));
          return rect.left<0 || rect.top<0 || rect.right>1281 || rect.bottom>721 ? failure('ARTIFACT_OVERFLOW',element) : null;
        };
        const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
        while(walker.nextNode()){
          const n=walker.currentNode;
          if(!n.textContent.trim() || n.parentElement.tagName==='STYLE') continue;
          const range=document.createRange();range.selectNodeContents(n);
          const rect=range.getBoundingClientRect();
          const s=getComputedStyle(n.parentElement);
          if(!rect.width || !rect.height || s.visibility!=='visible' || s.color==='rgba(0, 0, 0, 0)') return failure('ARTIFACT_UNREADABLE',n.parentElement);
          const outside=overflow(n.parentElement,rect,range.getClientRects());
          if(outside){
            if(!userEdit) return outside;
            recordWarning(outside);
          }
          let background=null;
          for(let e=n.parentElement;e;e=e.parentElement){
            const p=getComputedStyle(e);const r=e.getBoundingClientRect();
            if(Number(p.opacity)===0 || p.visibility!=='visible') return failure('ARTIFACT_UNREADABLE',n.parentElement);
            if(background===null && p.backgroundColor!=='rgba(0, 0, 0, 0)') background=p.backgroundColor;
            if(['hidden','clip','auto','scroll'].includes(p.overflow) && (rect.right>r.right+1 || rect.bottom>r.bottom+1 || rect.left<r.left-1 || rect.top<r.top-1)){
              const issue=failure('ARTIFACT_OVERFLOW',n.parentElement);
              if(!userEdit) return issue;
              recordWarning(issue);
            }
          }
          if(s.color===(background??'rgb(255, 255, 255)')) return failure('ARTIFACT_UNREADABLE',n.parentElement);
        }
        for(const image of document.images){
          const r=image.getBoundingClientRect();
          const outside=!r.width||!r.height?failure('ARTIFACT_OVERFLOW',image):overflow(image,r,[r]);
          if(outside){
            if(!userEdit) return outside;
            recordWarning(outside);
          }
        }
        const layoutIssue = (${inspectControlledLayout.toString()})();
        if(layoutIssue){
          if(userEdit&&(layoutIssue.code==='ARTIFACT_OVERFLOW'||layoutIssue.code==='ARTIFACT_LAYOUT_GEOMETRY')){
            recordWarning(layoutIssue);
          } else {
            return layoutIssue;
          }
        }
        return {code:'ok',regions:extractRegions(),warnings};
      })()`
}

/** A protocol failure and a refused slide are reported as distinct DeckError codes. */
export function parseValidationReport(report: unknown): RenderCheckResult {
  if (!object(report) || report.exceptionDetails || !object(report.result) || !object(report.result.value))
    throw new DeckError('ARTIFACT_RENDERER_FAILED')

  const validation = report.result.value
  if (typeof validation.code !== 'string') throw new DeckError('ARTIFACT_RENDERER_FAILED')
  if (validation.code === 'ok') {
    try {
      return {
        regions: decodeEditableRegions(validation.regions),
        warnings: decodeLayoutWarnings(validation.warnings),
      }
    } catch {
      throw new DeckError('ARTIFACT_RENDERER_FAILED')
    }
  }
  if (
    !allowedCodes.includes(validation.code) ||
    typeof validation.path !== 'string' ||
    validation.path.length > 130 ||
    typeof validation.expected !== 'string' ||
    validation.expected.length > 250
  )
    throw new DeckError('ARTIFACT_RENDERER_FAILED')

  throw new DeckError(validation.code, [
    {
      code: validation.code,
      path: validation.path,
      message: 'The rendered slide fails visibility or viewport validation.',
      expected: validation.expected,
    },
  ])
}
