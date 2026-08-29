/**
 * 接口地址前缀。
 *
 * 🔴 为什么需要这个：部署到 qiangwall.cn/tiaoji/ 这种子路径时设了 basePath，
 * 但 Next 的 basePath 只管 <Link>、<Image> 和静态资源，**不碰 JS 里的 fetch**。
 * 所以 fetch('/api/meta') 会打到站点根 qiangwall.cn/api/meta（404），
 * 页面能开、状态码 200、但数据全是空的 —— 排查时很容易被"200"骗过去。
 *
 * NEXT_PUBLIC_ 前缀才会被编译进客户端代码，普通环境变量在浏览器里读不到。
 */
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || ''

/** api('/api/meta') → '/tiaoji/api/meta'（子路径部署）或 '/api/meta'（本地） */
export function api(path: string) {
  return `${BASE}${path}`
}
