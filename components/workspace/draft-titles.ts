import { isTripPurpose, TRIP_PURPOSES } from "../../lib/workspace/draft-start";
import { validDate } from "../../lib/workspace/model";
import { formatDate } from "./editor-types";

type ApplicationTrip = { createdAt: Date; purpose: string; arrivalDate: string; departureDate: string };

export function applicationTitle(application: ApplicationTrip) {
  const purpose = isTripPurpose(application.purpose) ? TRIP_PURPOSES[application.purpose] : "赴澳行程";
  const hasArrival = validDate(application.arrivalDate);
  const date = hasArrival ? application.arrivalDate : application.departureDate;
  if (hasArrival || validDate(date)) {
    const [year, month] = date.split("-");
    return `${purpose} · ${year}年${Number(month)}月${hasArrival ? "赴澳" : "离澳"}`;
  }
  return `${purpose} · ${formatDate(application.createdAt, true)} 创建`;
}
