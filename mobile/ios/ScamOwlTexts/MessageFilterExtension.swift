import IdentityLookup

/// iPhone text filter: Messages asks ScamOwl about texts from people who aren't in your contacts.
/// ScamOwl checks them ON THE PHONE with its scam rules and moves scams to the Junk folder.
/// Nothing is sent anywhere. Turn on: Settings → Apps → Messages → Unknown & Spam → ScamOwl.
final class MessageFilterExtension: ILMessageFilterExtension {}

extension MessageFilterExtension: ILMessageFilterQueryHandling {
    func handle(_ queryRequest: ILMessageFilterQueryRequest,
                context: ILMessageFilterExtensionContext,
                completion: @escaping (ILMessageFilterQueryResponse) -> Void) {
        let response = ILMessageFilterQueryResponse()
        let text = queryRequest.messageBody ?? ""
        let sender = queryRequest.sender ?? ""
        let result = ScamOwlCheck.check(sender: sender, text: text)
        response.action = result.isJunk ? .junk : .none
        completion(response)
    }
}
