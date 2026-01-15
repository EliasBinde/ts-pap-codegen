import { XMLParser } from "fast-xml-parser";

export function parseXmlPreserveOrder(xml: string): any {
    const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: "@_",
        preserveOrder: true,
        trimValues: true,
        processEntities: true,
    });
    return parser.parse(xml);
}