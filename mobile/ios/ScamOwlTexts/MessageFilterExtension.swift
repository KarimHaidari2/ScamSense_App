import IdentityLookup

/// iPhone text filter: Messages asks ScamOwl about texts from people who aren't in your contacts.
/// ScamOwl checks them ON THE PHONE with its scam rules. Nothing is sent anywhere.
///  - Scams go to the Junk folder.
///  - Clear transactional texts (codes, deliveries, receipts) go to the Transactions tab,
///    and clear ads go to the Promotions tab, so real texts aren't lost in with the junk.
///  - Anything else is left where it is.
/// Turn on: Settings → Apps → Messages → Unknown & Spam → ScamOwl.
final class MessageFilterExtension: ILMessageFilterExtension {}

extension MessageFilterExtension: ILMessageFilterQueryHandling {
    func handle(_ queryRequest: ILMessageFilterQueryRequest,
                context: ILMessageFilterExtensionContext,
                completion: @escaping (ILMessageFilterQueryResponse) -> Void) {
        let response = ILMessageFilterQueryResponse()
        let text = queryRequest.messageBody ?? ""
        let sender = queryRequest.sender ?? ""
        let result = ScamOwlCheck.check(sender: sender, text: text)

        if result.isJunk {
            response.action = .junk
        } else if #available(iOS 16.0, *) {
            switch result.category {
            case "transaction":
                response.action = .transaction
                response.subAction = .transactionalOthers
            case "promotion":
                response.action = .promotion
                response.subAction = .promotionalOthers
            default:
                response.action = .none
            }
        } else {
            response.action = .none
        }
        completion(response)
    }
}
