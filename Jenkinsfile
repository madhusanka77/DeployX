pipeline {
    agent any
    options {
        disableConcurrentBuilds()
        timeout(time: 5, unit: 'MINUTES')
        skipDefaultCheckout()
    }
    parameters {
        string(name: 'COMMIT_SHA', defaultValue: '', description: 'Exact GitHub commit to validate')
    }
    stages {
        stage('Environment Check') {
            steps {
                sh 'java -version'
                sh 'git --version'
            }
        }
        stage('Commit and Source Validation') {
            steps {
                deleteDir()
                sh '''
                    set -eu
                    printf '%s\\n' "$COMMIT_SHA" | grep -Eq '^[0-9a-f]{40}$'
                    git init -q
                    git fetch --no-tags --depth=1 https://github.com/madhusanka77/deployx-react-demo.git refs/heads/main
                    test "$(git rev-parse FETCH_HEAD)" = "$COMMIT_SHA"
                    for file in package.json package-lock.json index.html src/App.jsx; do
                        test "$(git cat-file -t "$COMMIT_SHA:$file")" = blob
                    done
                    echo "Commit and required source files verified: $COMMIT_SHA"
                '''
            }
        }
    }
    post {
        always { deleteDir() }
        success { echo 'DeployX Jenkins validation successful!' }
        failure { echo 'DeployX Jenkins validation failed.' }
    }
}
