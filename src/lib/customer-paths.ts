export function internalCustomerPath(pathname: string) {
  return pathname.replace(/^\/(owner|seeker)(?=\/|$)/, (_, portal) =>
    portal === "owner" ? "/seller" : "/buyer",
  );
}

export function publicCustomerPath(pathname: string) {
  return pathname.replace(/^\/(seller|buyer)(?=\/|$)/, (_, portal) =>
    portal === "seller" ? "/owner" : "/seeker",
  );
}
