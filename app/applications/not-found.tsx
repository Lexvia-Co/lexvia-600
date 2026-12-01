import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return <section className="workspace-standing">
    <h1>无法打开这份申请</h1>
    <p>回到「我的申请」，就能看到这个账号的申请及到期时间。</p>
    <Button asChild><Link href="/applications">返回我的申请</Link></Button>
  </section>;
}
