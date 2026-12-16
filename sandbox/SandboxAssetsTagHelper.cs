using Microsoft.AspNetCore.Razor.TagHelpers;

// Compiled only into the Docker sandbox. Keep the legacy table widgets local
// and omit remote scripts (including analytics and the campus chart picker).
[HtmlTargetElement("script", Attributes = "[src^='https://']")]
[HtmlTargetElement("link", Attributes = "[href^='https://']")]
public class SandboxAssetsTagHelper : TagHelper
{
    public override void Process(TagHelperContext context, TagHelperOutput output)
    {
        var attribute = context.TagName == "script" ? "src" : "href";
        var url = output.Attributes[attribute].Value.ToString();
        if (url.StartsWith("https://cdn.datatables.net/"))
            output.Attributes.SetAttribute(attribute, "/datatables/" + System.IO.Path.GetFileName(url));
        else
            output.SuppressOutput();
    }
}
