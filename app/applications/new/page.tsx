import { auth, currentUser } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NewApplication } from "@/components/workspace/dashboard-controls";
import { getApplicationAccount } from "@/data/applications";
import { isRegistrationMode, isTripPurpose, isValidAge, isValidCount } from "@/lib/workspace/draft-start";

export const metadata = { title: "创建申请" };

function integerParam(value: string | string[] | undefined) {
  return typeof value === "string" && /^\d+$/.test(value) ? Number(value) : NaN;
}

export default async function NewApplicationPage({ searchParams }: PageProps<"/applications/new">) {
  const { userId } = await auth.protect();
  const account = await getApplicationAccount(userId);
  if (account?.applicationId) redirect("/applications");

  const query = await searchParams;
  const registeredType = account?.accountType ?? (await currentUser())?.unsafeMetadata.accountType;
  const age = integerParam(query.age);
  const count = integerParam(query.count);
  const hasParty = isValidAge(age) && isValidCount(count);

  return <div className="workspace-dashboard">
    <div><Link href="/applications" prefetch={false}>返回我的申请</Link></div>
    <header className="workspace-heading"><h1>创建申请</h1></header>
    <NewApplication
      registeredType={isRegistrationMode(registeredType) ? registeredType : undefined}
      initialType={isRegistrationMode(query.mode) ? query.mode : "individual"}
      initialPurpose={isTripPurpose(query.purpose) ? query.purpose : undefined}
      age={hasParty ? age : null}
      travellerCount={hasParty ? count : null}
    />
  </div>;
}
