import { getRequestConfig } from "next-intl/server";
import messages from "../../messages/en.json";

// English only, so no language in the URL and nothing to read from the request.
export default getRequestConfig(async () => ({ locale: "en", messages, timeZone: "UTC" }));
