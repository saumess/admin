export const sent = (r) => Boolean(r.dinner_passes?.dinner_mail_log?.length);
export const used = (r) => Boolean(r.dinner_passes?.used_at);
export function inGroup(r, status) {
  if (status === "due") return r.status === "pending" && !!r.pay_at_dinner;
  if (status === "pending") return r.status === "pending" && !r.pay_at_dinner;
  if (status === "all" || r.status === status) return true;
  if (r.status !== "approved") return false;
  if (status === "used") return used(r);
  if (status === "sent") return sent(r);
  return (
    status === "unsent" && Boolean(r.dinner_passes) && !used(r) && !sent(r)
  );
}
export function breakdown(rows) {
  return ["Veg", "Non-veg", "Total"].map((meal) => {
    const group = rows.filter((r) => meal === "Total" || r.meal === meal);
    const approved = group.filter((r) => r.status === "approved");
    const due = group.filter((r) => inGroup(r, "due"));
    const subscribers = approved.filter((r) => r.card).length;
    return {
      meal,
      approved: approved.length,
      subscribers,
      guests: approved.length - subscribers,
      amount: approved.reduce((n, r) => n + Number(r.amount_inr), 0),
      served: approved.filter(used).length,
      pending: group.filter((r) => inGroup(r, "pending")).length,
      due: due.length,
      outstanding: due.reduce((n, r) => n + Number(r.amount_inr), 0),
    };
  });
}
