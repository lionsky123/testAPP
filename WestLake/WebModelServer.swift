import Foundation
import Network

/// Safari can request immersive WebXR from a loopback origin. Keep the listener
/// in the app so the headset can serve its bundled assets without a Mac.
@MainActor
final class WebModelServer {
    static let shared = WebModelServer()

    private let queue = DispatchQueue(label: "westlake.web")
    private var listener: NWListener?
    private var pending: Task<URL, Error>?
    private let prefix = "/" + UUID().uuidString + "/"

    func pageURL() async throws -> URL {
        if let listener, case .ready = listener.state, let port = listener.port {
            return address(port)
        }
        if let pending { return try await pending.value }

        let task = Task { try await start() }
        pending = task
        defer { pending = nil }
        return try await task.value
    }

    private func address(_ port: NWEndpoint.Port) -> URL {
        URL(string: "http://127.0.0.1:\(port.rawValue)\(prefix)index.html#vision-mr")!
    }

    private func webFiles() throws -> [String: URL] {
        guard let root = Bundle.main.resourceURL?.appendingPathComponent("Web"),
              let enumerator = FileManager.default.enumerator(atPath: root.path) else {
            throw CocoaError(.fileNoSuchFile)
        }
        var routes: [String: URL] = [:]
        for case let path as String in enumerator {
            let file = root.appendingPathComponent(path)
            if try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true {
                routes[prefix + path] = file
            }
        }
        guard routes[prefix + "index.html"] != nil, routes[prefix + "diorama.js"] != nil else {
            throw CocoaError(.fileNoSuchFile)
        }
        return routes
    }

    private func start() async throws -> URL {
        let files = try webFiles()
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: .any)
        listener?.cancel()
        let server = try NWListener(using: parameters)
        listener = server
        let worker = queue
        server.newConnectionHandler = { connection in
            connection.start(queue: worker)
            StaticFileResponse.readRequest(connection, files: files)
        }
        let (states, continuation) = AsyncStream<NWListener.State>.makeStream()
        server.stateUpdateHandler = { continuation.yield($0) }
        defer {
            server.stateUpdateHandler = nil
            continuation.finish()
        }
        server.start(queue: queue)
        for await state in states {
            switch state {
            case .ready:
                if let port = server.port { return address(port) }
            case .failed(let error), .waiting(let error):
                server.cancel()
                throw error
            case .cancelled: throw CancellationError()
            default: break
            }
        }
        throw CancellationError()
    }
}

extension URL {
    func withLanguage(_ language: AppLanguage) -> URL {
        guard var components = URLComponents(url: self, resolvingAgainstBaseURL: false) else { return self }
        var query = components.queryItems ?? []
        query.removeAll { $0.name == "lang" }
        query.append(URLQueryItem(name: "lang", value: language.rawValue))
        components.queryItems = query
        return components.url ?? self
    }
}

private enum StaticFileResponse {
    static func readRequest(_ connection: NWConnection, files: [String: URL], prefix: Data = Data()) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 8192) { data, _, closed, error in
            guard let data, error == nil else { connection.cancel(); return }
            let header = prefix + data
            guard header.count <= 16384 else { connection.cancel(); return }
            guard header.range(of: Data("\r\n\r\n".utf8)) != nil else {
                if closed { connection.cancel() }
                else { readRequest(connection, files: files, prefix: header) }
                return
            }
            let request = String(decoding: header.prefix(while: { $0 != 13 }), as: UTF8.self).split(separator: " ")
            guard request.count == 3, ["GET", "HEAD"].contains(request[0]),
                  let path = request[1].split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).first,
                  let url = files[String(path)], let handle = try? FileHandle(forReadingFrom: url),
                  let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize else {
                let response = Data("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8)
                connection.send(content: response, completion: .contentProcessed { _ in connection.cancel() })
                return
            }
            let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8",
                         "css": "text/css; charset=utf-8", "txt": "text/plain; charset=utf-8",
                         "json": "application/json", "jpg": "image/jpeg"]
            let mime = types[url.pathExtension] ?? "application/octet-stream"
            let response = "HTTP/1.1 200 OK\r\nContent-Type: \(mime)\r\nContent-Length: \(size)\r\nConnection: close\r\n\r\n"
            let hasBody = request[0] == "GET"
            connection.send(content: Data(response.utf8), completion: .contentProcessed { error in
                if error == nil && hasBody { sendFile(handle, on: connection) }
                else { connection.cancel() }
            })
        }
    }

    private static func sendFile(_ handle: FileHandle, on connection: NWConnection) {
        guard let chunk = try? handle.read(upToCount: 256 * 1024), !chunk.isEmpty else {
            connection.cancel()
            return
        }
        connection.send(content: chunk, completion: .contentProcessed { error in
            if error == nil { sendFile(handle, on: connection) }
            else { connection.cancel() }
        })
    }
}
