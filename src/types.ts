export type MediaType = '漫画' | '动画' | '小说' | '游戏' | '资讯' | '其他'
export type Moment = {
  id: string
  title: string
  type: MediaType
  source: string
  note: string
  tags: string[]
  createdAt: string
  fileId?: string
  fileName?: string
  fileType?: string
  quote?: string
  favorite?: boolean
}

export const mediaTypes: MediaType[] = ['漫画', '动画', '小说', '游戏', '资讯', '其他']
export const typeMeta: Record<MediaType, { icon: string; accept: string; hint: string }> = {
  漫画: { icon: '▧', accept: 'image/*', hint: '上传漫画截图 · JPG、PNG、WebP' },
  动画: { icon: '▷', accept: 'video/*', hint: '上传动画片段 · MP4、MOV、WebM' },
  小说: { icon: '≋', accept: '.txt,text/plain', hint: '上传文字摘录 · TXT 文件' },
  游戏: { icon: '⌘', accept: 'video/*', hint: '上传游戏录像 · MP4、MOV、WebM' },
  资讯: { icon: '✳', accept: 'image/*,video/*,.txt,text/plain', hint: '上传配图、视频或文字' },
  其他: { icon: '✦', accept: 'image/*,video/*,.txt,text/plain', hint: '上传图片、视频或文字' },
}
